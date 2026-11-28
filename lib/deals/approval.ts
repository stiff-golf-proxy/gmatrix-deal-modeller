import 'server-only';
import { checkApproval, runScenario, type ApprovalCheck } from '@/lib/engine';
import { getSetting } from '@/lib/settings';
import { toEngineInput, type ScenarioDraft } from './scenario';

/** Run the selected scenario through the engine and the current approval rules. */
export async function evaluateApproval(selected: ScenarioDraft | undefined): Promise<ApprovalCheck & { error?: string }> {
  if (!selected || selected.lines.length === 0) return { required: false, reasons: [], error: 'Add products to the selected scenario first.' };
  const rules = await getSetting('approvalRules');
  try {
    return checkApproval(runScenario(toEngineInput(selected)), rules);
  } catch (e) {
    return { required: false, reasons: [], error: e instanceof Error ? e.message : 'The selected scenario can’t be calculated.' };
  }
}
