const discordConfig = require('../config/discord');
const {
  getLatestOutingNoticeMessageId,
  setLatestOutingNoticeMessageId,
} = require('../storage/outingNoticeStore');

const UNKNOWN_MESSAGE_ERROR_CODE = 10008;

function getOutingNoticeRoleIds() {
  const roleIds = discordConfig.outingNoticeRoleIds;

  if (roleIds.some((roleId) => !roleId)) {
    throw new Error(
      'DISCORD_GRADE_1_ROLE_ID, DISCORD_GRADE_2_ROLE_ID, and DISCORD_GRADE_3_ROLE_ID are required.',
    );
  }

  return roleIds;
}

function createOutingNoticeContent(roleIds) {
  return [
    `<@&${roleIds[0]}> <@&${roleIds[1]}> <@&${roleIds[2]}>`,
    '',
    '# :loudspeaker: 월 · 수 외출제 안내',
    '오늘은 월 · 수 외출제가 시행되는 날입니다!',
    '외출 시 반드시 GOMS를 이용해 주세요.',
    '',
    '## :alarm_clock: 외출 가능 시간',
    '**3학년 : 18:40:00 ~ 19:25:00**',
    '**2학년 : 18:45:00 ~ 19:25:00**',
    '**1학년 : 18:50:00 ~ 19:25:00**',
    '',
    '## :pushpin: 외출 시 유의사항',
    '* 석식 식사 후 외출해 주세요!',
    '* 운동화를 꼭 착용해 주세요! (크록스, 쪼리, 샌들 금지)',
    '* 흡연, 음주 등 학생 신분에 맞지 않는 행동 금지',
    '* 쓰레기 무단 투기 금지',
    '* 배달 음식 금지',
    '* 외부에서 구매한 음식은 가급적 밖에서 드시고, 쓰레기를 처리한 뒤 복귀해 주세요!',
    '',
    '## :hamburger: 음식물 반입 규정 안내',
    '**허용된 음식물 외에는 교사의 허락 없이 교내 및 기숙사로 반입할 수 없습니다.**',
    '* 과자, 음료수(카페 음료 포함), 자판기 판매 음식(포장된 빵, 젤리 등)은 반입 가능합니다.',
    '* 유제품은 멸균 우유만 허용합니다.',
    '* 편의점 간편식(삼각김밥, 김밥, 샌드위치), 과일, 일부 간식(붕어빵, 십원빵 등)은 반입 가능하지만 기숙사 반입은 금지합니다.',
    '* 허용 품목 외 즉석조리식품, 배달·포장 음식 및 별도의 조리가 필요한 식품은 반입을 금지합니다.',
    '',
    '반입 가능 여부가 애매한 음식은 외출제 담당 학생회에 문의해 주세요!',
    '음식물 관리 상태에 따라 해당 규정은 변경될 수 있습니다.',
    '',
    '**음식물 반입 규정을 위반할 경우 음식물 압수, 피켓 봉사 등의 조치가 이루어질 수 있으며, 위반 정도에 따라 학생부에 전달되어 추가 지도가 진행될 수 있습니다.**',
    '모두가 쾌적한 학교생활을 할 수 있도록 음식물 반입 규정을 꼭 지켜 주세요!',
    '',
    '## :no_entry_sign: 라면 반입 금지',
    '외출 시 라면을 구매해 교내로 가져오는 경우 압수 조치되며,',
    '이를 위해 검문이 시행될 수 있으니 꼭 유의해 주세요!',
    '',
    '## :warning: 외출제 복귀 시간 준수',
    '외출 복귀 시간(19:25:00)을 지키지 못할 경우',
    '**2주간의 외출 금지 및 피켓 봉사 4회**가 부과되며, **학생부의 별도 처벌 및 교육**이 진행될 예정입니다.',
    '외출제 이용 시 지각하지 않도록 꼭 주의해 주세요!',
    '',
    '### GSM 학생으로서 책임감 있고 즐거운 외출 부탁드립니다!',
  ].join('\n');
}

function createOutingNoticeMessagePayload(roleIds) {
  return {
    content: createOutingNoticeContent(roleIds),
    allowedMentions: {
      parse: [],
      roles: roleIds,
    },
  };
}

async function deletePreviousOutingNotice(channel, previousMessageId) {
  if (!previousMessageId) {
    return;
  }

  try {
    const previousMessage = await channel.messages.fetch(previousMessageId);
    await previousMessage.delete();
    console.log(`[OUTING_NOTICE] Previous notice deleted: ${previousMessageId}`);
  } catch (error) {
    if (error.code === UNKNOWN_MESSAGE_ERROR_CODE) {
      console.warn(`[OUTING_NOTICE] Previous notice was already deleted: ${previousMessageId}`);
      return;
    }

    console.error(`[OUTING_NOTICE] Failed to delete previous notice ${previousMessageId}:`, error);
  }
}

async function sendOutingNotice(client) {
  if (!discordConfig.outingNoticeChannelId) {
    throw new Error('DISCORD_OUTING_NOTICE_CHANNEL_ID is not configured.');
  }

  const roleIds = getOutingNoticeRoleIds();
  const channel = await client.channels.fetch(discordConfig.outingNoticeChannelId);

  if (!channel || !channel.isTextBased()) {
    throw new Error('Configured outing notice channel is not a text-based channel.');
  }

  const previousMessageId = getLatestOutingNoticeMessageId();
  const message = await channel.send(createOutingNoticeMessagePayload(roleIds));

  setLatestOutingNoticeMessageId(message.id);
  await deletePreviousOutingNotice(channel, previousMessageId);

  console.log(`[OUTING_NOTICE] Notice sent: ${message.id}`);
  return message;
}

module.exports = {
  createOutingNoticeContent,
  createOutingNoticeMessagePayload,
  sendOutingNotice,
};
