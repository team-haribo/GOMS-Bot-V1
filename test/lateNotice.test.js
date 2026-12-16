const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const stateDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'goms-late-notice-'));
process.env.OUTING_STATE_FILE = path.join(stateDirectory, 'automation-state.json');
process.env.DISCORD_RECRUITMENT_CHANNEL_ID = 'recruitment-channel';
process.env.GOMS_INTERNAL_API_URL = 'https://goms.example/api/v3/internal/student-council/discord/apply';
process.env.GOMS_INTERNAL_API_SECRET = 'test-secret';
delete process.env.GOMS_INTERNAL_LATE_API_URL;
delete process.env.LATE_NOTICE_CRON;

const automationStore = require('../src/storage/automationStore');
const { fetchLateStudents, getLateApiUrl } = require('../src/services/gomsApiService');
const { sendLateNotice } = require('../src/services/lateNoticeService');
const {
  LATE_NOTICE_TITLE,
  createLateNoticeEmbed,
  formatLateStudentList,
} = require('../src/embeds/lateNoticeEmbed');
const {
  DEFAULT_LATE_NOTICE_CRON,
  TIMEZONE,
  createLateNoticeCronJob,
  getLateNoticeCronConfig,
} = require('../src/cron/lateNoticeCron');

const LATE_RESULT = {
  date: '2026-12-16',
  students: [
    { name: '박민수', grade: 9, department: 'IOT', lateCount: 2, comingAt: '2026-12-16T19:25:01' },
    { name: '김철수', grade: 10, department: 'SW', lateCount: 1, comingAt: '2026-12-16T19:25:01' },
  ],
};

function createFakeDiscordClient() {
  const sentPayloads = [];
  const channel = {
    isTextBased: () => true,
    send: async (payload) => {
      sentPayloads.push(payload);
      return { id: `late-message-${sentPayloads.length}` };
    },
  };

  return {
    client: {
      channels: {
        fetch: async (channelId) => {
          assert.equal(channelId, 'recruitment-channel');
          return channel;
        },
      },
    },
    sentPayloads,
  };
}

test('late API URL is derived from the existing internal API origin', () => {
  assert.equal(getLateApiUrl(), 'https://goms.example/api/v3/internal/late');
});

test('late API URL can be overridden', () => {
  process.env.GOMS_INTERNAL_LATE_API_URL = 'https://other.example/late';
  try {
    assert.equal(getLateApiUrl(), 'https://other.example/late');
  } finally {
    delete process.env.GOMS_INTERNAL_LATE_API_URL;
  }
});

test('fetchLateStudents sends the internal secret header and date param', async () => {
  const calls = [];
  const data = await fetchLateStudents('2026-12-16', async (url, options) => {
    calls.push({ url, options });
    return { data: LATE_RESULT };
  });

  assert.deepEqual(data, LATE_RESULT);
  assert.equal(calls[0].url, 'https://goms.example/api/v3/internal/late');
  assert.equal(calls[0].options.headers['X-Internal-Secret'], 'test-secret');
  assert.deepEqual(calls[0].options.params, { date: '2026-12-16' });
});

test('late notice embed lists students with grade, department, and late count', () => {
  const embed = createLateNoticeEmbed(LATE_RESULT).toJSON();

  assert.equal(embed.title, LATE_NOTICE_TITLE);
  assert.equal(embed.description, ['• 9기 IoT 박민수 · 누적 2회', '• 10기 SW 김철수 · 누적 1회'].join('\n'));
  assert.deepEqual(embed.fields, [{ name: '인원', value: '2명', inline: true }]);
  assert.equal(embed.footer.text, '기준일: 2026-12-16');
});

test('late student list is truncated under the embed description limit', () => {
  const students = Array.from({ length: 300 }, (_, index) => ({
    name: `학생${index}`,
    grade: 10,
    department: 'SW',
    lateCount: 1,
  }));
  const description = formatLateStudentList(students);

  assert.ok(description.length <= 4096);
  assert.match(description, /\n외 \d+명$/);
});

test('sendLateNotice sends an embed to the recruitment channel', async () => {
  const { client, sentPayloads } = createFakeDiscordClient();
  const message = await sendLateNotice(client, async () => LATE_RESULT);

  assert.equal(message.id, 'late-message-1');
  assert.equal(sentPayloads.length, 1);
  assert.equal(sentPayloads[0].embeds[0].toJSON().title, LATE_NOTICE_TITLE);
});

test('sendLateNotice skips sending when there are no late students', async () => {
  const { client, sentPayloads } = createFakeDiscordClient();
  const message = await sendLateNotice(client, async () => ({ date: '2026-12-16', students: [] }));

  assert.equal(message, null);
  assert.equal(sentPayloads.length, 0);
});

test('late notice cron uses the default Monday/Wednesday 19:25:30 KST schedule', () => {
  assert.deepEqual(getLateNoticeCronConfig(), {
    expression: DEFAULT_LATE_NOTICE_CRON,
    timezone: TIMEZONE,
  });
  assert.equal(DEFAULT_LATE_NOTICE_CRON, '30 25 19 * * 1,3');
});

test('late notice cron respects the auto-send toggle', async () => {
  let scheduledTask;
  let sendCount = 0;
  const schedule = (expression, task, options) => {
    scheduledTask = task;
    assert.equal(options.timezone, TIMEZONE);
    return { expression };
  };
  const sendNotice = async () => {
    sendCount += 1;
    return { id: 'late-message' };
  };

  createLateNoticeCronJob({}, DEFAULT_LATE_NOTICE_CRON, schedule, sendNotice);

  automationStore.setAutoSendEnabled(false);
  await scheduledTask();
  assert.equal(sendCount, 0);

  automationStore.setAutoSendEnabled(true);
  await scheduledTask();
  assert.equal(sendCount, 1);
});
