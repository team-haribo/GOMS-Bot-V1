const cron = require('node-cron');
const { sendLateNotice } = require('../services/lateNoticeService');
const { isAutoSendEnabled } = require('../storage/automationStore');

const TIMEZONE = 'Asia/Seoul';
// GOMS 서버의 지각 자동 처리(월·수 19:25:01)가 끝난 뒤 조회하도록 30초 여유를 둔다.
const DEFAULT_LATE_NOTICE_CRON = '30 25 19 * * 1,3';

function getLateNoticeCronConfig() {
  return {
    expression: process.env.LATE_NOTICE_CRON || DEFAULT_LATE_NOTICE_CRON,
    timezone: TIMEZONE,
  };
}

function createLateNoticeCronJob(
  client,
  expression,
  schedule = cron.schedule,
  sendNotice = sendLateNotice,
) {
  return schedule(
    expression,
    async () => {
      if (!isAutoSendEnabled()) {
        console.log('[CRON] Late notice send skipped because auto-send is disabled.');
        return;
      }

      try {
        const message = await sendNotice(client);

        if (message) {
          console.log(`[CRON] Late notice sent: ${message.id}`);
        }
      } catch (error) {
        console.error('[CRON] Failed to send late notice:', error);
      }
    },
    {
      timezone: TIMEZONE,
    },
  );
}

function startLateNoticeCron(client) {
  const { expression, timezone } = getLateNoticeCronConfig();
  const job = createLateNoticeCronJob(client, expression);

  console.log(`[CRON] Registered late notice schedule: ${expression} (${timezone})`);
  return job;
}

module.exports = {
  DEFAULT_LATE_NOTICE_CRON,
  TIMEZONE,
  createLateNoticeCronJob,
  getLateNoticeCronConfig,
  startLateNoticeCron,
};
