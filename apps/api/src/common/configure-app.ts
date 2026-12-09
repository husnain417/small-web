import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiError, ApiErrorFilter } from './api-error.js';
import { JsonBodyGuard } from './json-body.guard.js';

/**
 * Largest JSON request body. A page may be 200 KB (`MAX_HTML_BYTES`) and JSON
 * escaping can make it longer on the wire, so the body limit is well above it.
 */
export const JSON_BODY_LIMIT = '1mb';

/**
 * Everything `main.ts` and the HTTP tests must set up the same way: body
 * limit, JSON only bodies, CORS, validation and the error shape. Call it before `init`/`listen`.
 */
export function configureApp(app: NestExpressApplication): void {
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000' });
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) =>
        new ApiError(400, 'validation_failed', 'The request is not valid.', {
          details: issues.map((issue) => {
            const path = (issue.path ?? [])
              .map((part) => String(typeof part === 'object' ? part.key : part))
              .join('.');
            return path ? `${path}: ${issue.message}` : issue.message;
          }),
        }),
    }),
  );
  app.useGlobalGuards(new JsonBodyGuard());
  app.useGlobalFilters(new ApiErrorFilter());
}
