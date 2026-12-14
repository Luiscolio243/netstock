import { describe, expect, it } from 'vitest';
import { describeUsage } from './labels.js';

describe('describeUsage', () => {
  it('is null when nothing uses the record, so it can be deleted', () => {
    expect(describeUsage({ devices: 0, users: 0, agentKeys: 0 })).toBeNull();
  });

  it('names what keeps it, in singular or plural', () => {
    expect(describeUsage({ devices: 1 })).toBe('1 equipo');
    expect(describeUsage({ devices: 54, users: 2 })).toBe('54 equipos y 2 usuarios');
    expect(describeUsage({ devices: 3, users: 1, agentKeys: 2 })).toBe(
      '3 equipos, 1 usuario y 2 API keys del agente',
    );
    expect(describeUsage({ devices: 0, events: 1 })).toBe('1 movimiento en el historial');
  });
});
