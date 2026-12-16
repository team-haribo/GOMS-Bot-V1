const discordConfig = require('../config/discord');
const { createLateNoticeEmbed } = require('../embeds/lateNoticeEmbed');
const { fetchLateStudents } = require('./gomsApiService');

// 지각자가 없으면 메시지를 보내지 않고 null을 반환한다.
async function sendLateNotice(client, fetchLates = fetchLateStudents) {
  if (!discordConfig.recruitmentChannelId) {
    throw new Error('DISCORD_RECRUITMENT_CHANNEL_ID is not configured.');
  }

  const result = await fetchLates();
  const students = Array.isArray(result?.students) ? result.students : [];

  if (!students.length) {
    console.log(`[LATE_NOTICE] Skipped because there are no late students on ${result?.date}.`);
    return null;
  }

  const channel = await client.channels.fetch(discordConfig.recruitmentChannelId);

  if (!channel || !channel.isTextBased()) {
    throw new Error('Configured recruitment channel is not a text-based channel.');
  }

  const message = await channel.send({
    embeds: [createLateNoticeEmbed(result)],
  });

  console.log(`[LATE_NOTICE] Notice sent: ${message.id} (${students.length} students)`);
  return message;
}

module.exports = {
  sendLateNotice,
};
