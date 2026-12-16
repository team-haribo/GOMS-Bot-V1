require('dotenv').config();

const { Client } = require('discord.js');
const discordConfig = require('./config/discord');
const { startRecruitmentCron } = require('./cron/recruitmentCron');
const { startOutingNoticeCron } = require('./cron/outingNoticeCron');
const { startLateNoticeCron } = require('./cron/lateNoticeCron');
const discordService = require('./services/discordService');
const { handleRecruitmentCommand } = require('./services/commandService');

const client = new Client({
  intents: discordConfig.intents,
});

client.once('clientReady', (readyClient) => {
  try {
    startRecruitmentCron(readyClient);
    startOutingNoticeCron(readyClient);
    startLateNoticeCron(readyClient);
  } catch (error) {
    console.error('[CRON] Failed to register cron jobs:', error);
  }
});

client.on('messageCreate', async (message) => {
  if (message.author.bot) {
    return;
  }

  try {
    await handleRecruitmentCommand(message);
  } catch (error) {
    console.error('[COMMAND] Failed to handle message command:', error);
  }
});

client.on('error', (error) => {
  console.error('[RECRUITMENT] Discord client error:', error);
});

// TODO: Register commands and application services.
discordService.initialize(client);

client.login(discordConfig.token).catch((error) => {
  console.error('[RECRUITMENT] Failed to login Discord client:', error);
  process.exitCode = 1;
});

module.exports = client;
