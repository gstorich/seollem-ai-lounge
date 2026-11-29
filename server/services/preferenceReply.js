// Retry only obvious teasing evasions to ordinary preference questions.
// Do not treat private information, boundaries, or genuine uncertainty as errors.
function isEvasive(question, reply) {
  const q=String(question||''), r=String(reply||'');
  if (!/(?:좋아하|좋아하는|마음에\s*드는|즐겨\s*(?:듣|보|먹)|가장\s*좋아|제일\s*좋아)/u.test(q)) return false;
  if (!/(?:가수|노래|음악|영화|드라마|책|작가|음식|커피|동물|취미|색깔)/u.test(q)) return false;
  if (/(?:말하기\s*싫|말하고\s*싶지\s*않|불편|모르겠|기억.{0,5}안|못\s*정|없어요|없어|딱히\s*없)/u.test(r)) return false;
  return /(?:이름|정답|대답|답|그건|그거).{0,20}(?:아껴\s*둘|비밀(?:로|이에요|이야)|나중에\s*(?:알려|말해)|아직\s*(?:비밀|안\s*알려)|대기.{0,8}민망)|아껴\s*두(?:고|겠|려|는)|아껴\s*둔(?:다|다니|다고|거|다고요)|(?:나중|다음)(?:에|\s*감상\s*시간에).{0,30}(?:알려\s*드릴|알려\s*줄|말해\s*줄|말씀드릴|틀어\s*드릴)/u.test(r);
}
function isPreferenceQuestion(question) {
  return /(?:좋아하|좋아하는|마음에\s*드는|즐겨\s*(?:듣|보|먹)|가장\s*좋아|제일\s*좋아)/u.test(question||'') && /(?:가수|노래|음악|영화|드라마|책|작가|음식|커피|동물|취미|색깔)/u.test(question||'');
}
module.exports={isEvasive,isPreferenceQuestion};
