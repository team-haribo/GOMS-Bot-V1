const { EmbedBuilder } = require('discord.js');

const LATE_NOTICE_TITLE = '⏰ 오늘의 외출제 지각자';
const LATE_NOTICE_COLOR = 0xe67e22;
const DESCRIPTION_LIMIT = 4000;

const DEPARTMENT_LABELS = {
  SW: 'SW',
  IOT: 'IoT',
  AI: 'AI',
};

function formatLateStudent(student) {
  const department = DEPARTMENT_LABELS[student.department] || student.department;
  return `• ${student.grade}기 ${department} ${student.name} · 누적 ${student.lateCount}회`;
}

// Discord embed description 한도(4096자)를 넘지 않도록 넘치는 학생은 "외 N명"으로 줄인다.
function formatLateStudentList(students) {
  const lines = students.map(formatLateStudent);
  const shown = [];
  let length = 0;

  for (const line of lines) {
    if (length + line.length + 1 > DESCRIPTION_LIMIT) {
      break;
    }

    shown.push(line);
    length += line.length + 1;
  }

  const rest = lines.length - shown.length;
  return rest === 0 ? shown.join('\n') : `${shown.join('\n')}\n외 ${rest}명`;
}

function createLateNoticeEmbed(result) {
  const students = Array.isArray(result?.students) ? result.students : [];

  return new EmbedBuilder()
    .setColor(LATE_NOTICE_COLOR)
    .setTitle(LATE_NOTICE_TITLE)
    .setDescription(formatLateStudentList(students))
    .addFields({
      name: '인원',
      value: `${students.length}명`,
      inline: true,
    })
    .setFooter({
      text: `기준일: ${result?.date || '알 수 없음'}`,
    });
}

module.exports = {
  LATE_NOTICE_TITLE,
  createLateNoticeEmbed,
  formatLateStudent,
  formatLateStudentList,
};
