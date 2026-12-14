/**
 * Action Helper Utilities
 * -----------------------
 * Usage:
 *   const actions = getAvailableActions(job, statusActionMatrix, systemState);
 *   actions.forEach(a => renderButton(a, isActionEnabled(job,a,systemState)));
 *
 *   // Batch:
 *   const batch = getBatchAvailableActions(selectedJobs, statusActionMatrix, systemState);
 *
 * Exports:
 *   - getActionsForStatus(status, matrix)
 *   - isActionEnabled(job, actionDesc, systemState)
 *   - getAvailableActions(job, matrix, systemState) -> [{...actionDesc, enabled, reason}]
 *   - getBatchAvailableActions(jobs[], matrix, systemState) -> [{ id, enabled, reason, applicableCount }]
 *   - getPrimaryAction(job, matrix, systemState) -> actionDesc or null
 *
 * systemState: {
 *   activeDownloadsSize: number,      // currently active downloads count
 *   maxParallel: number,              // parallel download limit
 *   globalSettings: {...}             // place for future flags
 * }
 */

const DEFAULT_BATCH_CAPABLE = new Set([
  'start','pause','resume','cancel','delete','retry'
]);

/**
 * Returns array of action descriptors for a given status from matrix (or empty array).
 */
function getActionsForStatus(status, matrix) {
  return (matrix && matrix[status]) ? matrix[status].slice().sort((a,b)=> (a.priority||100)-(b.priority||100)) : [];
}

/**
 * Evaluate if a single action is enabled for a given job and systemState
 * Returns { enabled: boolean, reason: string|null }
 *
 * Conditions considered (examples):
 *  - start: only when queued AND activeDownloads < maxParallel
 *  - pause: only when downloading
 *  - resume: when paused or failed or waiting_for_url or retrying (and activeDownloads limit allows)
 *  - cancel: allowed in many states but may be disabled if cancelling
 *  - delete: only when finished/failed/cancelled/completed etc.
 *  - newUrl: often always allowed (returns enabled)
 *  - retry: when failed or broken
 *
 * You can extend this with more advanced checks (job-specific, policy flags)
 */
function isActionEnabled(job, actionDesc, systemState = {}) {
  const st = (job && job.status) ? job.status : 'unknown';
  const id = actionDesc.id;
  const active = systemState.activeDownloadsSize || 0;
  const maxParallel = systemState.maxParallel || 2;
  const progress = (job && job.progress && typeof job.progress.percent === 'number') ? job.progress.percent : null;
  const lastError = job && job.lastError ? job.lastError : null;
  const canResume = !!(job && job.canResume);
  const segmentsTotal = job && job.segments ? job.segments.length : null;
  const segmentsDownloaded = job && job.segments ? (job.segments.filter(s=>s.downloaded).length) : null;

  // Default: enabled unless a rule disables it
  let enabled = true;
  let reason = null;

  switch (id) {
    case 'start':
      enabled = (st === 'queued' || st === 'failed') && (active < maxParallel);
      if (!enabled && active >= maxParallel) reason = 'Maximale parallele Downloads erreicht';
      if (!enabled && st !== 'queued' && st !== 'failed') reason = 'Job nicht in Queue';
      break;

    case 'pause':
      enabled = (st === 'downloading');
      if (!enabled) reason = 'Job nicht aktiv';
      break;

    case 'resume':
      // allowed if paused OR failed OR waiting_for_url OR retrying
      enabled = ['paused','failed','waiting_for_url','retrying','verifying'].includes(st) && (active < maxParallel);
      if (!enabled && active >= maxParallel) reason = 'Maximale parallele Downloads erreicht';
      if (!enabled && !['paused','failed','waiting_for_url','retrying','verifying'].includes(st)) reason = 'Job nicht pausiert/fehlgeschlagen/warte auf URL';
      break;

    case 'cancel':
      // disable when already cancelling or cancelled or completed
      enabled = !['cancelling','cancelled','completed'].includes(st);
      if (!enabled) reason = 'Job in Abbruch/Abgeschlossen';
      break;

    case 'delete':
      enabled = ['completed','failed','cancelled','completed_partial'].includes(st);
      if (!enabled) reason = 'Löschen nur bei fertigen/fehlerhaften Jobs';
      break;

    case 'open_folder':
      // allowed only if target path exists on server (UI might not know). Default true if status completed or downloading
      enabled = ['completed','downloading','paused','completed_partial'].includes(st);
      if (!enabled) reason = 'Ordner nicht verfügbar für diesen Status';
      break;

    case 'retry':
      enabled = ['failed','broken','retrying'].includes(st);
      if (!enabled) reason = 'Retry nur für fehlgeschlagene Jobs';
      break;

    case 'new_url':
      // always allowed, but if job active maybe disabled? we'll allow always
      enabled = true;
      break;

    case 'force_resume':
      // advanced: only if job has segments and is failed/broken and can't normally resume
      enabled = ['failed','broken'].includes(st) && (!canResume) && (segmentsTotal && segmentsTotal>0);
      if (!enabled) reason = 'Force Resume nur für fehlgeschlagene Segment-Jobs ohne normalen Resume';
      break;

    case 'inspect_segments':
      enabled = (job && job.segments && job.segments.length>0);
      if (!enabled) reason = 'Keine Segment-Informationen vorhanden';
      break;

    case 'download_log':
      enabled = true;
      break;

    case 'show_log':
      enabled = true;
      break;

    default:
      // fallback: enable if action present in matrix; but it's safer to allow and let server enforce
      enabled = true;
  }

  return { enabled, reason };
}

/**
 * Returns full array of actions with enabled flag + reason for rendering
 * Each element: { ...actionDesc, enabled: bool, reason: string|null }
 */
function getAvailableActions(job, matrix, systemState = {}) {
  const actions = getActionsForStatus(job.status, matrix);
  return actions.map(a => {
    const evalRes = isActionEnabled(job, a, systemState);
    return Object.assign({}, a, { enabled: !!evalRes.enabled, reason: evalRes.reason || null });
  });
}

/**
 * Batch (multiple selection) helper:
 * - For a set of selected jobs, return actions that are "batch-safe" and enabled for ALL selected jobs.
 * - Returns array of { id, type, label, enabled, reason, applicableCount }
 *
 * Behavior:
 *  - Only actions listed in DEFAULT_BATCH_CAPABLE are considered for batch (override if needed)
 *  - Action enabled when isActionEnabled returns enabled for every job and server limits allow (e.g. start respects maxParallel considering all)
 */
function getBatchAvailableActions(jobs, matrix, systemState = {}) {
  if (!Array.isArray(jobs) || jobs.length === 0) return [];

  // Collect candidate action ids from each job's available actions intersection
  const perJobActionIds = jobs.map(j => getActionsForStatus(j.status, matrix).map(a=>a.id));
  // intersection
  const intersection = perJobActionIds.reduce((acc, arr) => acc.filter(x => arr.includes(x)));

  // filter to those batch-capable
  const batchCandidates = intersection.filter(id => DEFAULT_BATCH_CAPABLE.has(id));

  const results = [];
  for (const id of batchCandidates) {
    // find descriptor from matrix for first job that has it
    const actionDesc = getActionsForStatus(jobs[0].status, matrix).find(a=>a.id===id);
    // verify enabled for all jobs
    let allEnabled = true;
    let firstReason = null;
    for (const j of jobs) {
      const evalRes = isActionEnabled(j, actionDesc, systemState);
      if (!evalRes.enabled) { allEnabled = false; firstReason = evalRes.reason; break; }
    }

    // Additional system-level checks: e.g. starting N jobs must not exceed maxParallel
    if (allEnabled && id === 'start') {
      const active = systemState.activeDownloadsSize || 0;
      const maxParallel = systemState.maxParallel || 2;
      // how many new starts requested? = jobs.length
      if (active + jobs.length > maxParallel) {
        allEnabled = false;
        firstReason = `Start würde maxParallel (${maxParallel}) überschreiten`;
      }
    }

    results.push({
      id: actionDesc.id,
      type: actionDesc.type,
      label: actionDesc.label,
      enabled: allEnabled,
      reason: allEnabled ? null : firstReason,
      applicableCount: jobs.length
    });
  }

  // sort by priority (lowest first)
  return results.sort((a,b) => ( (matrix && matrix[jobs[0].status] && matrix[jobs[0].status].find(x=>x.id===a.id)?.priority) || 100 ) - 
                              ( (matrix && matrix[jobs[0].status] && matrix[jobs[0].status].find(x=>x.id===b.id)?.priority) || 100 ));
}

/**
 * Which button should be primary / highlighted for a job?
 * Returns actionDesc (the matrix entry) or null
 *
 * Heuristics:
 *  - downloading -> 'pause'
 *  - queued -> 'start' (if start enabled)
 *  - paused -> 'resume'
 *  - failed/broken -> 'retry' or 'new_url' (prefer retry if auto-retries available)
 *  - waiting_for_url -> 'new_url'
 *  - completed -> 'open_folder'
 */
function getPrimaryAction(job, matrix, systemState={}) {
  const candidates = {
    'downloading': 'pause',
    'queued': 'start',
    'preparing': 'cancel',
    'paused': 'resume',
    'retrying': 'force_resume',
    'failed': 'retry',
    'broken': 'new_url',
    'waiting_for_url': 'new_url',
    'completed': 'open_folder',
    'completed_partial': 'inspect_segments',
    'cancelled': 'delete'
  };
  const prefer = candidates[job.status] || null;
  if (!prefer) return null;
  const actions = getActionsForStatus(job.status, matrix);
  const found = actions.find(a=>a.id === prefer);
  if (!found) return null;
  const evalRes = isActionEnabled(job, found, systemState);
  return evalRes.enabled ? found : null;
}

/* ==========================
   Example usage
   ==========================
   const matrix = statusActionMatrix; // from earlier JSON
   const systemState = { activeDownloadsSize: 1, maxParallel: 2 };
   const jobActions = getAvailableActions(job, matrix, systemState);
   const batch = getBatchAvailableActions(selectedJobs, matrix, systemState);
   const primary = getPrimaryAction(job, matrix, systemState);
*/

//// Export for module systems (CommonJS / ES) AND Browser
if (typeof module !== 'undefined' && module.exports) {
  // Für Node.js/CommonJS
  module.exports = {
    getActionsForStatus,
    isActionEnabled,
    getAvailableActions,
    getBatchAvailableActions,
    getPrimaryAction
  };
} else {
  // 👇 FÜR BROWSER - DAS FEHLT NOCH:
  window.ActionHelper = {
    getActionsForStatus,
    isActionEnabled,
    getAvailableActions,
    getBatchAvailableActions,
    getPrimaryAction
  };
}
