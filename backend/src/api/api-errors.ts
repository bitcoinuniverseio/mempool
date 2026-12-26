import { NextFunction, Request, Response } from 'express';
import { handleError } from '../utils/api';

/** Ends the list of routes, so that a wrong path is answered like every other mistake and not with a page. */
export function unknownRoute(req: Request, res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  handleError(req, res, 404, 'There is no such address in this API');
}

const BODY: Record<number, string> = {
  400: 'The request body could not be read. Check that it is valid JSON',
  413: 'The request body is too large',
  415: 'This kind of request body is not supported',
};

/** What the body parsers refuse. Every other error keeps its way to the framework. */
export function unreadableBody(error: { status?: unknown; type?: unknown }, req: Request, res: Response, next: NextFunction): void {
  const text = typeof error?.type === 'string' && typeof error.status === 'number' ? BODY[error.status] : undefined;
  if (!text || res.headersSent) { next(error); return; }
  handleError(req, res, error.status as number, text);
}
