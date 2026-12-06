import type express from 'express';

/*
 * Express 4 does not understand promises: if an async route handler rejects,
 * Express never learns about it. The request is left OPEN forever (the browser
 * spins with no response) and the rejection surfaces as unhandledRejection.
 *
 * That was the real cause of "hindi ako makapag-login" — one Instructor
 * approving a duty log that had already been deleted threw P2025 inside an
 * async handler, and the API died with it.
 *
 * `asyncHandler` forwards the rejection to `next(err)` so the error middleware
 * in app.ts can answer with a real status code instead of hanging the request.
 *
 * Wrap every async route handler with this.
 */
export function asyncHandler<
  Req extends express.Request = express.Request,
  Res extends express.Response = express.Response,
>(
  handler: (req: Req, res: Res, next: express.NextFunction) => unknown | Promise<unknown>,
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req as Req, res as Res, next)).catch(next);
  };
}
