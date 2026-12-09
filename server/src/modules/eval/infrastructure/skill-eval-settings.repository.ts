import { eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { SkillEvalSettingsRepository } from '../domain/ports.js';

/** Drizzle implementation of the per-skill eval settings (host agent choice, AC-77). */
export class DrizzleSkillEvalSettingsRepository implements SkillEvalSettingsRepository {
  constructor(private readonly db: Db) {}

  async getHostAgentId(skillId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ hostAgentId: t.skillEvalSettings.hostAgentId })
      .from(t.skillEvalSettings)
      .where(eq(t.skillEvalSettings.skillId, skillId));
    return row?.hostAgentId ?? null;
  }

  async setHostAgentId(skillId: string, hostAgentId: string | null): Promise<void> {
    await this.db
      .insert(t.skillEvalSettings)
      .values({ skillId, hostAgentId })
      .onConflictDoUpdate({ target: t.skillEvalSettings.skillId, set: { hostAgentId } });
  }
}
