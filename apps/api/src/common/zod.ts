import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { z, type ZodType } from 'zod';

/**
 * Validates and transforms a request part with a zod schema from @netstock/shared.
 * The same schemas power the web forms, so client and server rules never drift apart.
 */
export class ZodValidationPipe<T extends ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: result.error.issues[0]?.message ?? 'Datos inválidos',
        details: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    return result.data;
  }
}

export const zod = <T extends ZodType>(schema: T) => new ZodValidationPipe(schema);

function toJsonSchema(schema: ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

/** Documents a zod body schema in Swagger. */
export const ApiZodBody = (schema: ZodType) => ApiBody({ schema: toJsonSchema(schema) as never });

/** Documents each property of a zod object as a Swagger query parameter. */
export function ApiZodQuery(schema: ZodType): MethodDecorator {
  const json = toJsonSchema(schema) as { properties?: Record<string, Record<string, unknown>> };
  const decorators = Object.entries(json.properties ?? {}).map(([name, prop]) =>
    ApiQuery({ name, required: false, schema: prop as never }),
  );
  return (target, key, descriptor) => {
    for (const d of decorators) d(target, key, descriptor);
  };
}
