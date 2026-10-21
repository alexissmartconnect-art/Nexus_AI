/**
 * Fail-closed policy for client-supplied programs.
 * Preset rendering is allowed; arbitrary code requires an OS-level sandbox that
 * is not currently configured in the hosted server.
 */
export interface ScriptExecutionRefusal {
  status: 501;
  code: 'UNSANDBOXED_SCRIPT_EXECUTION_DISABLED';
  error: string;
}

export function refuseUnisolatedClientScript(value: unknown): ScriptExecutionRefusal | null {
  if (value === undefined || value === null) return null;
  return {
    status: 501,
    code: 'UNSANDBOXED_SCRIPT_EXECUTION_DISABLED',
    error: 'L’exécution de scripts fournis par le client est désactivée tant qu’un bac à sable OS isolé n’est pas configuré. Aucun script client n’a été exécuté.',
  };
}
