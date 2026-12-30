const jobs = new Map();

function registerJob(key, { label, intervalLabel }) {
  if (!jobs.has(key)) {
    jobs.set(key, {
      key,
      label: label || key,
      intervalLabel: intervalLabel || '',
      registeredAt: new Date().toISOString(),
      lastRunAt: null,
      lastStatus: 'pending',
      lastSummary: '',
      lastError: null,
      runCount: 0,
    });
  }
}

function recordJobRun(key, { status = 'ok', summary = '', error = null } = {}) {
  const existing = jobs.get(key) || {
    key,
    label: key,
    intervalLabel: '',
    registeredAt: new Date().toISOString(),
    runCount: 0,
  };
  jobs.set(key, {
    ...existing,
    lastRunAt: new Date().toISOString(),
    lastStatus: status,
    lastSummary: summary || '',
    lastError: error ? String(error) : null,
    runCount: (existing.runCount || 0) + 1,
  });
}

function getJobsStatus() {
  return Array.from(jobs.values());
}

module.exports = { registerJob, recordJobRun, getJobsStatus };
