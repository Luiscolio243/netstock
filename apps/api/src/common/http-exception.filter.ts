import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { Prisma } from '../generated/prisma/client.js';

/**
 * Turns every error into the ApiError shape ({ statusCode, message, code?, details? }).
 * Known Prisma errors become 404/409 instead of leaking as 500s.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.toResponse(exception);
    if (status >= 500) this.logger.error(exception instanceof Error ? exception.stack : exception);
    res.status(status).json(body);
  }

  private toResponse(exception: unknown): { status: number; body: Record<string, unknown> } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const body =
        typeof response === 'string'
          ? { statusCode: status, message: response }
          : { statusCode: status, ...(response as Record<string, unknown>) };
      if (Array.isArray(body.message)) body.message = body.message.join(', ');
      // Multer's size limit answers in English; the UI shows this message as is.
      if (status === HttpStatus.PAYLOAD_TOO_LARGE && !('code' in body)) {
        body.message = 'El archivo es demasiado grande';
      }
      return { status, body };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          status: HttpStatus.CONFLICT,
          body: { statusCode: 409, code: 'UNIQUE_VIOLATION', message: 'Ya existe un registro con ese valor' },
        };
      }
      if (exception.code === 'P2025') {
        return { status: HttpStatus.NOT_FOUND, body: { statusCode: 404, message: 'Registro no encontrado' } };
      }
      if (exception.code === 'P2003') {
        return {
          status: HttpStatus.BAD_REQUEST,
          body: { statusCode: 400, message: 'Referencia inválida a otro registro' },
        };
      }
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { statusCode: 500, message: 'Error interno del servidor' },
    };
  }
}
