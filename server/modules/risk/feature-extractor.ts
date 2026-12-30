import type {
  CustomerRecord,
  DeviceRecord,
  IpAddressRecord,
  TransactionFeatures,
  TransactionRecord,
} from '../risk-desk/domain.ts';

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers between two coordinates.
 */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const earthRadiusKm = 6371;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c * 10) / 10;
}

export interface FeatureExtractionContext {
  transaction: Omit<TransactionRecord, 'risk_score' | 'risk_level' | 'decision' | 'latest_assessment_id' | 'status'>;
  customer: CustomerRecord;
  device: DeviceRecord | null;
  ipAddress: IpAddressRecord | null;
  customerHistory: TransactionRecord[];
  deviceAccountIds: Set<string>;
  isDeviceNewForCustomer: boolean;
}

/**
 * Phase 2: Deterministic feature extraction across amount anomaly,
 * sliding-window velocity, device intelligence, impossible travel,
 * and IP reputation.
 */
export function extractTransactionFeatures(ctx: FeatureExtractionContext): TransactionFeatures {
  const { transaction, customer, device, ipAddress, customerHistory, deviceAccountIds } = ctx;
  const txTimeMs = Date.parse(transaction.occurred_at);

  // Exclude self if re-assessing an existing transaction
  const prior = customerHistory
    .filter((item) => item.id !== transaction.id && Date.parse(item.occurred_at) <= txTimeMs)
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));

  // Rolling amount mean and population std dev (require >= 3 samples for z-score stability)
  const sampleCount = prior.length;
  const avgAmount =
    sampleCount > 0 ? prior.reduce((sum, item) => sum + item.amount, 0) / sampleCount : transaction.amount;

  let stdAmount = 0;
  if (sampleCount >= 3) {
    const variance =
      prior.reduce((sum, item) => sum + (item.amount - avgAmount) ** 2, 0) / sampleCount;
    stdAmount = Math.sqrt(variance);
  }

  const amountRatio = sampleCount >= 1 && avgAmount > 0 ? transaction.amount / avgAmount : 1;
  const amountZScore =
    sampleCount >= 3 && stdAmount > 0 ? (transaction.amount - avgAmount) / stdAmount : 0;

  // Sliding-window velocity counters (10m and 1h)
  const tenMinMs = 10 * 60 * 1000;
  const oneHourMs = 60 * 60 * 1000;
  const txCount10m = prior.filter((item) => txTimeMs - Date.parse(item.occurred_at) <= tenMinMs).length + 1;
  const lastHourTx = prior.filter((item) => txTimeMs - Date.parse(item.occurred_at) <= oneHourMs);
  const txCount1h = lastHourTx.length + 1;
  const txAmount1h = lastHourTx.reduce((sum, item) => sum + item.amount, 0) + transaction.amount;

  // Geographical deviation / impossible travel heuristic
  let distanceFromLastKm = 0;
  let hoursSinceLastTx: number | null = null;
  let impossibleTravelSpeedKmh = 0;
  let locationDeviationDetected = false;

  const previousTx = prior[0];
  if (previousTx) {
    const diffMs = Math.max(0, txTimeMs - Date.parse(previousTx.occurred_at));
    hoursSinceLastTx = Math.round((diffMs / 3_600_000) * 100) / 100;

    const prevLat = previousTx.location.latitude;
    const prevLon = previousTx.location.longitude;
    const currLat = transaction.location.latitude;
    const currLon = transaction.location.longitude;

    if (
      prevLat !== undefined &&
      prevLon !== undefined &&
      currLat !== undefined &&
      currLon !== undefined
    ) {
      distanceFromLastKm = haversineKm(prevLat, prevLon, currLat, currLon);
      if (hoursSinceLastTx > 0) {
        impossibleTravelSpeedKmh = Math.round((distanceFromLastKm / hoursSinceLastTx) * 10) / 10;
      } else if (distanceFromLastKm > 100) {
        impossibleTravelSpeedKmh = distanceFromLastKm * 10;
      }
      if (distanceFromLastKm >= 500 && impossibleTravelSpeedKmh >= 800) {
        locationDeviationDetected = true;
      }
    }

    if (
      !locationDeviationDetected &&
      previousTx.location.country_code !== transaction.location.country_code &&
      hoursSinceLastTx <= 6
    ) {
      locationDeviationDetected = true;
    }
  }

  const ipIsProxy = ipAddress?.is_proxy ?? false;
  const ipIsVpn = ipAddress?.is_vpn ?? false;
  const ipIsMalicious = ipAddress?.is_malicious ?? false;
  const ipReputationScore = ipAddress?.reputation_score ?? 85;
  const ipRiskFlag = ipIsProxy || ipIsVpn || ipIsMalicious || ipReputationScore < 45;

  return {
    transaction_id: transaction.id,
    amount: transaction.amount,
    customer_tx_count: sampleCount,
    customer_avg_amount: Math.round(avgAmount * 100) / 100,
    customer_std_amount: Math.round(stdAmount * 100) / 100,
    amount_ratio_to_avg: Math.round(amountRatio * 100) / 100,
    amount_zscore: Math.round(amountZScore * 100) / 100,
    device_is_new: device ? ctx.isDeviceNewForCustomer : false,
    device_linked_accounts: device ? Math.max(1, deviceAccountIds.size) : 0,
    location_deviation_detected: locationDeviationDetected,
    distance_from_last_km: distanceFromLastKm,
    hours_since_last_tx: hoursSinceLastTx,
    impossible_travel_speed_kmh: impossibleTravelSpeedKmh,
    transaction_count_10m: txCount10m,
    transaction_count_1h: txCount1h,
    transaction_amount_1h: Math.round(txAmount1h * 100) / 100,
    ip_is_proxy: ipIsProxy,
    ip_is_vpn: ipIsVpn,
    ip_is_malicious: ipIsMalicious,
    ip_risk_flag: ipRiskFlag,
    ip_reputation_score: ipReputationScore,
    channel: transaction.channel,
    transaction_type: transaction.transaction_type,
    currency: transaction.currency,
    customer_account_tier: customer.account_tier,
    extracted_at: new Date().toISOString(),
  };
}
