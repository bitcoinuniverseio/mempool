import { Application, Request, Response } from 'express';
import { QuantumEvidenceError, quantumService } from './quantum.service';
import { PqsbValidationError, pqsbSegwitService } from './pqsb-indexer';
import { handleError } from '../../../utils/api';

/** An absent source is a 503 that names the source, never a 500 and never an empty list. */
function fail(req: Request, res: Response, e: unknown, fallback: string): void {
  if (e instanceof QuantumEvidenceError || e instanceof PqsbValidationError) {
    res.status(e.status).json({ stage: e.code, error: e.message });
    return;
  }
  handleError(req, res, 500, e instanceof Error ? e.message : fallback);
}

class QuantumRoutes {
  public initRoutes(app: Application): void {
    const prefix = '/api/v1/intelligence/quantum/';

    app
      .get(prefix + 'overview', this.$getOverview)
      .get(prefix + 'cohorts', this.$getCohorts)
      .get(prefix + 'history', this.$getHistory)
      .post(prefix + 'audit', this.$postAudit)
      .post(prefix + 'migration-plans', this.$postMigrationPlan)
      .get(prefix + 'pqsb', this.$getPqsbFeed)
      .get(prefix + 'pqsb/feed', this.$getPqsbFeed)
      .get(prefix + 'pqsb/tx/:txid', this.$getPqsbTx)
      .get(prefix + 'pqsb/health', this.$getPqsbHealth);
  }

  private async $getOverview(req: Request, res: Response): Promise<void> {
    try {
      const overview = quantumService.getOverview();
      res.json(overview);
    } catch (e) {
      fail(req, res, e, 'Failed to fetch quantum overview');
    }
  }

  private async $getCohorts(req: Request, res: Response): Promise<void> {
    try {
      const cohorts = quantumService.getCohorts();
      res.json(cohorts);
    } catch (e) {
      fail(req, res, e, 'Failed to fetch quantum cohorts');
    }
  }

  private async $getHistory(req: Request, res: Response): Promise<void> {
    try {
      const history = quantumService.getRecentReveals();
      res.json(history);
    } catch (e) {
      fail(req, res, e, 'Failed to fetch quantum reveal history');
    }
  }

  private async $postAudit(req: Request, res: Response): Promise<void> {
    try {
      const { identifier } = req.body || {};
      const result = quantumService.auditAddressOrOutpoint(identifier);
      res.json(result);
    } catch (e) {
      fail(req, res, e, 'Failed to audit identifier');
    }
  }

  private async $postMigrationPlan(req: Request, res: Response): Promise<void> {
    try {
      const result = quantumService.generateMigrationPlan(req.body);
      res.json(result);
    } catch (e) {
      fail(req, res, e, 'Failed to generate migration plan');
    }
  }

  private async $getPqsbFeed(req: Request, res: Response): Promise<void> {
    try {
      const result = await pqsbSegwitService.getFeed({
        limitRaw: req.query.limit,
        cursorRaw: req.query.cursor,
        layoutRaw: req.query.layout,
        includeUnknownRaw: req.query.include_unknown,
      });
      res.setHeader('Cache-Control', 'public, max-age=15');
      res.json(result);
    } catch (e) {
      fail(req, res, e, 'Failed to fetch PQSB-SegWit feed');
    }
  }

  private async $getPqsbTx(req: Request, res: Response): Promise<void> {
    try {
      const result = await pqsbSegwitService.getTransactionLookup(req.params.txid);
      res.setHeader('Cache-Control', 'public, max-age=30');
      res.json(result);
    } catch (e) {
      fail(req, res, e, 'Failed to fetch PQSB-SegWit transaction evidence');
    }
  }

  private async $getPqsbHealth(req: Request, res: Response): Promise<void> {
    try {
      const result = await pqsbSegwitService.getHealth();
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (e) {
      fail(req, res, e, 'Failed to fetch PQSB-SegWit health');
    }
  }
}

export default new QuantumRoutes();
