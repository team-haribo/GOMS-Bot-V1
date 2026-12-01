const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const stateDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'goms-outing-notice-'));
process.env.OUTING_STATE_FILE = path.join(stateDirectory, 'automation-state.json');
process.env.DISCORD_OUTING_NOTICE_CHANNEL_ID = 'outing-notice-channel';
process.env.DISCORD_GRADE_1_ROLE_ID = 'grade-1-role';
process.env.DISCORD_GRADE_2_ROLE_ID = 'grade-2-role';
process.env.DISCORD_GRADE_3_ROLE_ID = 'grade-3-role';
delete process.env.OUTING_NOTICE_CRON;

const automationStore = require('../src/storage/automationStore');
const outingNoticeService = require('../src/services/outingNoticeService');
const {
  DEFAULT_OUTING_NOTICE_CRON,
  TIMEZONE,
  createOutingNoticeCronJob,
  getOutingNoticeCronConfig,
} = require('../src/cron/outingNoticeCron');

const ROLE_IDS = ['grade-1-role', 'grade-2-role', 'grade-3-role'];

function createFakeDiscordClient(options = {}) {
  const calls = [];
  const sentPayloads = [];
  let messageSequence = 0;

  const channel = {
    isTextBased: () => true,
    messages: {
      fetch: async (messageId) => {
        calls.push(`fetch:${messageId}`);

        if (options.fetchError) {
          throw options.fetchError;
        }

        return {
          delete: async () => {
            calls.push(`delete:${messageId}`);
            if (options.deleteError) {
              throw options.deleteError;
            }
          },
        };
      },
    },
    send: async (payload) => {
      calls.push('send');
      if (options.sendError) {
        throw options.sendError;
      }

      sentPayloads.push(payload);
      messageSequence += 1;
      return { id: `new-message-${messageSequence}` };
    },
  };

  return {
    client: {
      channels: {
        fetch: async (channelId) => {
          calls.push(`channel:${channelId}`);
          return channel;
        },
      },
    },
    calls,
    sentPayloads,
  };
}

test.beforeEach(() => {
  automationStore.setAutoSendEnabled(true);
  automationStore.setLatestOutingNoticeMessageId(null);
});

test('uses the Monday/Wednesday 13:10 KST schedule by default', () => {
  assert.equal(DEFAULT_OUTING_NOTICE_CRON, '10 13 * * 1,3');
  assert.deepEqual(getOutingNoticeCronConfig(), {
    expression: '10 13 * * 1,3',
    timezone: 'Asia/Seoul',
  });
  assert.equal(TIMEZONE, 'Asia/Seoul');
});

test('allows the outing notice cron expression to be overridden', () => {
  process.env.OUTING_NOTICE_CRON = '0 14 * * 1,3';
  assert.equal(getOutingNoticeCronConfig().expression, '0 14 * * 1,3');
  delete process.env.OUTING_NOTICE_CRON;
});

test('skips cron delivery while auto-send is disabled and sends when enabled', async () => {
  let scheduledJob;
  let sendCount = 0;
  const schedule = (expression, handler, options) => {
    scheduledJob = { expression, handler, options };
    return scheduledJob;
  };
  const sendNotice = async () => {
    sendCount += 1;
    return { id: 'cron-message' };
  };

  createOutingNoticeCronJob({}, DEFAULT_OUTING_NOTICE_CRON, schedule, sendNotice);
  assert.equal(scheduledJob.expression, DEFAULT_OUTING_NOTICE_CRON);
  assert.deepEqual(scheduledJob.options, { timezone: 'Asia/Seoul' });

  automationStore.setAutoSendEnabled(false);
  await scheduledJob.handler();
  assert.equal(sendCount, 0);

  automationStore.setAutoSendEnabled(true);
  await scheduledJob.handler();
  assert.equal(sendCount, 1);
});

test('sends to the independent outing channel with exactly three allowed role mentions', async () => {
  const fake = createFakeDiscordClient();

  await outingNoticeService.sendOutingNotice(fake.client);

  assert.deepEqual(fake.calls, ['channel:outing-notice-channel', 'send']);
  assert.deepEqual(fake.sentPayloads[0].allowedMentions, {
    parse: [],
    roles: ROLE_IDS,
  });
  assert.match(fake.sentPayloads[0].content, /^<@&grade-1-role> <@&grade-2-role> <@&grade-3-role>\n\n/);
  assert.match(fake.sentPayloads[0].content, /# :loudspeaker: 월 · 수 외출제 안내/);
  assert.match(fake.sentPayloads[0].content, /외부에서 구매한 음식은 가급적 밖에서 드시고, 쓰레기를 처리한 뒤 복귀해 주시기 바랍니다\./);
  assert.equal(automationStore.getLatestOutingNoticeMessageId(), 'new-message-1');
});

test('includes food restriction guidance and violation handling in the notice', async () => {
  const fake = createFakeDiscordClient();

  await outingNoticeService.sendOutingNotice(fake.client);

  const content = fake.sentPayloads[0].content;
  assert.match(content, /## :hamburger: 음식물 반입 규정 안내/);
  assert.match(content, /과자, 음료수\(카페 음료 포함\) 등은 반입할 수 있습니다\./);
  assert.match(content, /햄버거, 치킨, 피자 등 외부 조리 음식은 교사의 허락 없이 반입할 수 없습니다\./);
  assert.match(content, /편의점 간편식, 빵, 우유, 계란, 과일 등의 반입 여부는 추후 협의를 거쳐 별도로 안내할 예정입니다\./);
  assert.match(content, /음식물 반입 규정을 위반할 경우 해당 음식물 압수, 피켓 봉사 등의 조치가 이루어질 수 있으며, 위반 정도에 따라 학생부에 전달되어 추가 지도가 진행될 수 있습니다\./);
});

test('includes updated food rule change guidance in the notice', async () => {
  const fake = createFakeDiscordClient();

  await outingNoticeService.sendOutingNotice(fake.client);

  const content = fake.sentPayloads[0].content;
  assert.match(content, /## :loudspeaker: 음식물 반입 규정 변경 안내/);
  assert.match(content, /편의점 간편식은 삼각김밥, 김밥, 샌드위치만 허용하며, 기숙사 반입은 금지합니다\./);
  assert.match(content, /유제품은 멸균 우유만 허용합니다\./);
  assert.match(content, /해당 규정은 내일 외출제\(12\/2, 수\)부터 적용됩니다\./);
});

test('sends the new notice before deleting the previous notice', async () => {
  automationStore.setLatestOutingNoticeMessageId('old-message');
  const fake = createFakeDiscordClient();

  await outingNoticeService.sendOutingNotice(fake.client);

  assert.deepEqual(fake.calls, [
    'channel:outing-notice-channel',
    'send',
    'fetch:old-message',
    'delete:old-message',
  ]);
  assert.equal(automationStore.getLatestOutingNoticeMessageId(), 'new-message-1');
});

test('keeps the previous message ID when new notice delivery fails', async () => {
  automationStore.setLatestOutingNoticeMessageId('old-message');
  const fake = createFakeDiscordClient({ sendError: new Error('send failed') });

  await assert.rejects(() => outingNoticeService.sendOutingNotice(fake.client), /send failed/);
  assert.deepEqual(fake.calls, ['channel:outing-notice-channel', 'send']);
  assert.equal(automationStore.getLatestOutingNoticeMessageId(), 'old-message');
});

test('keeps the new notice when the previous message is missing or cannot be deleted', async (t) => {
  await t.test('previous message was already deleted', async () => {
    automationStore.setLatestOutingNoticeMessageId('missing-message');
    const fake = createFakeDiscordClient({ fetchError: { code: 10008 } });

    await outingNoticeService.sendOutingNotice(fake.client);
    assert.equal(automationStore.getLatestOutingNoticeMessageId(), 'new-message-1');
  });

  await t.test('delete permission/API error', async () => {
    automationStore.setLatestOutingNoticeMessageId('old-message');
    const fake = createFakeDiscordClient({ deleteError: new Error('missing permission') });

    await outingNoticeService.sendOutingNotice(fake.client);
    assert.equal(automationStore.getLatestOutingNoticeMessageId(), 'new-message-1');
  });
});

test('persists auto-send status and latest notice ID for a later module load', () => {
  automationStore.setAutoSendEnabled(false);
  automationStore.setLatestOutingNoticeMessageId('persistent-message');

  const persisted = JSON.parse(fs.readFileSync(automationStore.stateFilePath, 'utf8'));
  assert.deepEqual(persisted, {
    autoSendEnabled: false,
    latestOutingNoticeMessageId: 'persistent-message',
  });

  delete require.cache[require.resolve('../src/storage/automationStore')];
  const reloadedStore = require('../src/storage/automationStore');
  assert.equal(reloadedStore.isAutoSendEnabled(), false);
  assert.equal(reloadedStore.getLatestOutingNoticeMessageId(), 'persistent-message');
});
