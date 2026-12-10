import { Logger, PayloadTooLargeException, HttpStatus, type ArgumentsHost } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { AllExceptionsFilter } from './http-exception.filter.js';
import { looksLikeImage } from './image.js';

describe('looksLikeImage', () => {
  const pad = (bytes: number[]) => Buffer.concat([Buffer.from(bytes), Buffer.alloc(16)]);

  it('accepts JPEG, PNG and WebP by their magic bytes', () => {
    expect(looksLikeImage(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(looksLikeImage(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    expect(looksLikeImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe(true);
  });

  it('rejects other content even if it was sent as an image', () => {
    expect(looksLikeImage(Buffer.from('<?php system($_GET["c"]); ?>'))).toBe(false);
    expect(looksLikeImage(Buffer.from('%PDF-1.7 ......'))).toBe(false);
    expect(looksLikeImage(Buffer.from([0xff, 0xd8]))).toBe(false);
  });
});

describe('AllExceptionsFilter', () => {
  const run = (exception: unknown) => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const host = { switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost;
    new AllExceptionsFilter().catch(exception, host);
    return { status: res.status.mock.calls[0]![0] as number, body: res.json.mock.calls[0]![0] };
  };

  it('never leaks internal error details', () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined); // expected 500 log
    const { status, body } = run(new Error('connect ECONNREFUSED postgres://netstock:secret@db'));
    expect(status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(JSON.stringify(body)).not.toContain('secret');
    expect(body.message).toBe('Error interno del servidor');
  });

  it('maps a unique-constraint race to 409', () => {
    const err = new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
    expect(run(err).status).toBe(409);
  });

  it('translates the upload size error but keeps coded 413 messages', () => {
    expect(run(new PayloadTooLargeException('File too large')).body.message).toBe(
      'El archivo es demasiado grande',
    );
    const coded = new PayloadTooLargeException({
      statusCode: 413,
      code: 'EXPORT_TOO_LARGE',
      message: 'Acota',
    });
    expect(run(coded).body.message).toBe('Acota');
  });
});
