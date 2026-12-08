import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface WrappedPayload<T> {
  data: T;
  meta?: unknown;
}

@Injectable()
export class ResponseTransformInterceptor<T> implements NestInterceptor<T, unknown> {
  intercept(_context: ExecutionContext, next: CallHandler<T>): Observable<unknown> {
    return next.handle().pipe(
      map((payload: unknown) => {
        if (
          payload &&
          typeof payload === 'object' &&
          '__raw' in (payload as Record<string, unknown>)
        ) {
          return (payload as { __raw: unknown }).__raw;
        }
        if (
          payload &&
          typeof payload === 'object' &&
          'items' in (payload as Record<string, unknown>) &&
          'meta' in (payload as Record<string, unknown>)
        ) {
          const paged = payload as { items: unknown; meta: unknown };
          return {
            success: true,
            data: paged.items,
            meta: paged.meta,
            timestamp: new Date().toISOString(),
          };
        }

        return {
          success: true,
          data: payload,
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}
