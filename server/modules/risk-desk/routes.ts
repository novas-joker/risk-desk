import { Router } from 'express';
import {
  ingestTransactionSchema,
  isValidUuid,
  listTransactionsQuerySchema,
  scanForSensitiveCredentials,
} from '../../../src/shared/schemas/transaction.ts';
import {
  addInvestigationEvidenceSchema,
  addInvestigationNoteSchema,
  createInvestigationSchema,
  createRuleSchema,
  createUserSchema,
  DECISIONS,
  INVESTIGATION_STATUSES,
  PRIORITIES,
  reviewDecisionSchema,
  RISK_LEVELS,
  updateInvestigationSchema,
  updateRuleSchema,
  updateSettingsSchema,
  updateUserSchema,
  type InvestigationStatus,
  type Priority,
  type RiskDecision,
  type RiskLevel,
  type UserRole,
  USER_ROLES,
} from '../../../src/shared/schemas/risk-desk.ts';
import {
  SensitiveDataRejectedError,
  ValidationError,
} from '../../shared/errors.ts';
import { signJwt, verifyJwt, verifyPassword } from '../../shared/crypto.ts';
import type { ActorContext, RiskDeskService } from './service.ts';

function extractActor(headers: Record<string, string | string[] | undefined>): ActorContext {
  const authHeader = headers['authorization'];
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const verified = verifyJwt(authHeader.slice(7));
    if (verified && USER_ROLES.includes(verified.role as UserRole)) {
      return { name: verified.name, role: verified.role as UserRole };
    }
  }
  const actorName = typeof headers['x-actor-name'] === 'string' ? headers['x-actor-name'].trim() : '';
  const actorRole = typeof headers['x-actor-role'] === 'string' ? headers['x-actor-role'].trim() : '';
  return {
    name: actorName || 'Marcus Vance',
    role: USER_ROLES.includes(actorRole as UserRole) ? (actorRole as UserRole) : 'RISK_MANAGER',
  };
}

function parseZodIssues(error: { issues: Array<{ path: PropertyKey[]; message: string }> }) {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.') || 'body',
    message: issue.message,
  }));
}

export function createApiRouter(service: RiskDeskService): Router {
  const router = Router();

  // --- Health & Event Bus ---
  router.get('/health', (_req, res) => {
    res.json(service.getHealth());
  });
  router.get('/health/database', (_req, res) => {
    res.json(service.getHealth().components.database);
  });
  router.get('/health/redis', (_req, res) => {
    res.json(service.getHealth().components.redis);
  });
  router.get('/health/kafka', (_req, res) => {
    res.json({
      ...service.getHealth().components.kafka,
      topics: service.eventBus.getTopicStats(),
    });
  });
  router.get('/events/status', (_req, res) => {
    res.json({
      topics: service.eventBus.getTopicStats(),
      recent_events: service.eventBus.getRecentEvents(30),
      dead_letter_queue: service.eventBus.getDeadLetterQueue(),
    });
  });

  // --- Auth (optional JWT sign-in / dev session check) ---
  router.post('/auth/login', (req, res, next) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      const user = Array.from(service.store.users.values()).find(
        (u) => u.email.toLowerCase() === email && u.active,
      );
      if (!user || !verifyPassword(password, user.password_hash)) {
        res.status(401).json({
          error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
        });
        return;
      }
      user.last_login_at = new Date().toISOString();
      const token = signJwt({ sub: user.id, email: user.email, name: user.full_name, role: user.role });
      const { password_hash: _pw, ...safeUser } = user;
      res.json({ access_token: token, token_type: 'Bearer', user: safeUser });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/me', (req, res) => {
    const actor = extractActor(req.headers);
    res.json({ actor });
  });

  // --- Phase 1–5: Transactions & Risk Assessment ---
  router.post('/transactions', (req, res, next) => {
    try {
      const findings = scanForSensitiveCredentials(req.body);
      if (findings.length > 0) {
        throw new SensitiveDataRejectedError(
          'Payload rejected: raw sensitive payment credentials must not be transmitted or stored.',
          findings.map((f) => ({ path: f.path, message: f.reason })),
        );
      }

      const parsed = ingestTransactionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Transaction payload failed validation.', parseZodIssues(parsed.error));
      }

      const rawIdemHeader = req.headers['idempotency-key'];
      const idempotencyKey =
        typeof rawIdemHeader === 'string' && rawIdemHeader.trim().length > 0
          ? rawIdemHeader.trim()
          : undefined;
      if (idempotencyKey && (idempotencyKey.length < 8 || idempotencyKey.length > 128)) {
        throw new ValidationError('Idempotency-Key header must be between 8 and 128 characters.');
      }

      const actor = extractActor(req.headers);
      const { detail, replayed } = service.ingestTransaction(parsed.data, idempotencyKey, actor);

      if (replayed) {
        res.setHeader('X-Idempotency-Replayed', 'true');
        res.status(200).json({ ...detail, idempotency_replayed: true });
        return;
      }

      res.status(201).json({ ...detail, idempotency_replayed: false });
    } catch (err) {
      next(err);
    }
  });

  router.get('/transactions', (req, res, next) => {
    try {
      const parsed = listTransactionsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new ValidationError('Invalid transaction query parameters.', parseZodIssues(parsed.error));
      }

      const rawRisk = typeof req.query.risk_level === 'string' ? req.query.risk_level.toUpperCase() : undefined;
      const rawDecision = typeof req.query.decision === 'string' ? req.query.decision.toUpperCase() : undefined;

      const riskLevel = RISK_LEVELS.includes(rawRisk as RiskLevel) ? (rawRisk as RiskLevel) : undefined;
      const decision = DECISIONS.includes(rawDecision as RiskDecision)
        ? (rawDecision as RiskDecision)
        : undefined;

      res.json(service.listTransactions({ ...parsed.data, risk_level: riskLevel, decision }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/transactions/:transactionId', (req, res, next) => {
    try {
      const { transactionId } = req.params;
      if (!isValidUuid(transactionId)) {
        throw new ValidationError(`"${transactionId}" is not a valid transaction UUID.`);
      }
      res.json(service.getTransactionDetail(transactionId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/transactions/:transactionId/assess-risk', (req, res, next) => {
    try {
      const { transactionId } = req.params;
      if (!isValidUuid(transactionId)) {
        throw new ValidationError(`"${transactionId}" is not a valid transaction UUID.`);
      }
      res.json(service.reassessTransaction(transactionId, extractActor(req.headers)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/risk-assessments/:transactionId', (req, res, next) => {
    try {
      const { transactionId } = req.params;
      if (!isValidUuid(transactionId)) {
        throw new ValidationError(`"${transactionId}" is not a valid transaction UUID.`);
      }
      res.json(service.getRiskAssessment(transactionId));
    } catch (err) {
      next(err);
    }
  });

  // --- Phase 3: Rules Engine ---
  router.get('/rules', (req, res) => {
    const includeArchived = req.query.include_archived === 'true';
    res.json({ items: service.listRules(includeArchived) });
  });

  router.get('/rules/:ruleId/history', (req, res, next) => {
    try {
      res.json(service.getRuleHistory(req.params.ruleId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/rules', (req, res, next) => {
    try {
      const parsed = createRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Rule payload failed validation.', parseZodIssues(parsed.error));
      }
      res.status(201).json(service.createRule(parsed.data, extractActor(req.headers)));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/rules/:ruleId', (req, res, next) => {
    try {
      const parsed = updateRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Rule update payload failed validation.', parseZodIssues(parsed.error));
      }
      res.json(service.updateRule(req.params.ruleId, parsed.data, extractActor(req.headers)));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/rules/:ruleId', (req, res, next) => {
    try {
      res.json(service.archiveRule(req.params.ruleId, extractActor(req.headers)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/rules/:ruleId/test', (req, res, next) => {
    try {
      const transactionId =
        typeof req.body?.transaction_id === 'string' && req.body.transaction_id.trim()
          ? req.body.transaction_id.trim()
          : undefined;
      const overrideFeatures =
        req.body?.features && typeof req.body.features === 'object' ? req.body.features : undefined;
      res.json(service.testRule(req.params.ruleId, transactionId, overrideFeatures));
    } catch (err) {
      next(err);
    }
  });

  // --- Phase 6: Investigations ---
  router.get('/investigations', (req, res) => {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
    const rawPriority = typeof req.query.priority === 'string' ? req.query.priority.toUpperCase() : undefined;
    const status = INVESTIGATION_STATUSES.includes(rawStatus as InvestigationStatus)
      ? (rawStatus as InvestigationStatus)
      : undefined;
    const priority = PRIORITIES.includes(rawPriority as Priority) ? (rawPriority as Priority) : undefined;
    res.json({ items: service.listInvestigations(status, priority) });
  });

  router.post('/investigations', (req, res, next) => {
    try {
      const parsed = createInvestigationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Investigation payload failed validation.', parseZodIssues(parsed.error));
      }
      res.status(201).json(service.createInvestigation(parsed.data, extractActor(req.headers)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/investigations/:investigationId', (req, res, next) => {
    try {
      res.json(service.getInvestigation(req.params.investigationId));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/investigations/:investigationId', (req, res, next) => {
    try {
      const parsed = updateInvestigationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Investigation update failed validation.', parseZodIssues(parsed.error));
      }
      res.json(
        service.updateInvestigation(
          req.params.investigationId,
          parsed.data,
          extractActor(req.headers),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/investigations/:investigationId/notes', (req, res, next) => {
    try {
      const parsed = addInvestigationNoteSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Note payload failed validation.', parseZodIssues(parsed.error));
      }
      res.status(201).json(
        service.addInvestigationNote(
          req.params.investigationId,
          parsed.data.content,
          parsed.data.author,
          extractActor(req.headers),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/investigations/:investigationId/evidence', (req, res, next) => {
    try {
      const parsed = addInvestigationEvidenceSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Evidence payload failed validation.', parseZodIssues(parsed.error));
      }
      res.status(201).json(
        service.addInvestigationEvidence(
          req.params.investigationId,
          parsed.data,
          extractActor(req.headers),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  // --- Phase 7: Review Queue ---
  router.get('/review-queue', (_req, res) => {
    res.json(service.getReviewQueue());
  });

  router.patch('/review-queue/:transactionId/assign', (req, res, next) => {
    try {
      const analyst =
        typeof req.body?.analyst === 'string' && req.body.analyst.trim()
          ? req.body.analyst.trim()
          : null;
      res.json(service.assignReviewItem(req.params.transactionId, analyst, extractActor(req.headers)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/review-queue/:transactionId/decision', (req, res, next) => {
    try {
      const parsed = reviewDecisionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Review decision payload failed validation.', parseZodIssues(parsed.error));
      }
      res.status(201).json(
        service.submitReviewDecision(
          req.params.transactionId,
          parsed.data,
          extractActor(req.headers),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  // --- Phase 8: Entity Intelligence ---
  router.get('/customers', (_req, res) => {
    res.json({ items: service.listCustomers() });
  });

  router.get('/customers/:customerId', (req, res, next) => {
    try {
      res.json(service.getCustomerDetail(req.params.customerId));
    } catch (err) {
      next(err);
    }
  });

  router.get('/devices', (_req, res) => {
    res.json({ items: service.listDevices() });
  });

  router.get('/ip-intelligence', (_req, res) => {
    res.json({ items: service.listIpIntelligence() });
  });

  router.post('/ip-intelligence/lookup', (req, res, next) => {
    try {
      const ip = String(req.body?.ip_address ?? '').trim();
      if (!ip) throw new ValidationError('ip_address is required.');
      res.json(service.lookupIp(ip));
    } catch (err) {
      next(err);
    }
  });

  // --- Phase 10: Analytics, Audit & Settings ---
  router.get('/analytics/overview', (_req, res) => {
    res.json(service.getOverviewAnalytics());
  });

  router.get('/analytics/fraud-trends', (_req, res) => {
    res.json(service.getFraudAnalytics());
  });

  router.get('/audit-logs', (req, res) => {
    res.json({
      items: service.listAuditLogs({
        action: typeof req.query.action === 'string' ? req.query.action : undefined,
        resource_type: typeof req.query.resource_type === 'string' ? req.query.resource_type : undefined,
        actor: typeof req.query.actor === 'string' ? req.query.actor : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      }),
    });
  });

  router.get('/settings', (_req, res) => {
    res.json(service.getSettings());
  });

  router.patch('/settings', (req, res, next) => {
    try {
      const parsed = updateSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Settings payload failed validation.', parseZodIssues(parsed.error));
      }
      res.json(service.updateSettings(parsed.data, extractActor(req.headers)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/users', (_req, res) => {
    res.json({ items: service.listUsers() });
  });

  router.post('/users', (req, res, next) => {
    try {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('User payload failed validation.', parseZodIssues(parsed.error));
      }
      res.status(201).json(service.createUser(parsed.data, extractActor(req.headers)));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/users/:userId', (req, res, next) => {
    try {
      const parsed = updateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('User update failed validation.', parseZodIssues(parsed.error));
      }
      res.json(service.updateUser(req.params.userId, parsed.data, extractActor(req.headers)));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
