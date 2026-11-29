// Format generated Korean chat while preserving numbers, links and quoted periods.
// Only new AI replies pass through here; stored/customer messages are untouched.
module.exports = function chatPunctuation(text, options = {}) {
  const protectedText = /(https?:\/\/[^\s<>]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|"[^"\n]*"|'[^'\n]*'|“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|`[^`\n]*`)/gi;
  const formatted = text.split(protectedText).map((part, i) => i % 2 ? part :
    part.replace(/([가-힣ㄱ-ㅎㅏ-ㅣ])\.(?!\.)(?=\s|$)/g, '$1')
  ).join('');
  const protectedLinks = /(https?:\/\/[^\s<>]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|`[^`\n]*`)/gi;
  const withoutCommas = formatted.split(protectedLinks).map((part, i) => i % 2 ? part :
    part.replace(/,/g, (comma, index) =>
      /\d/.test(part[index - 1] || '') && /\d/.test(part[index + 1] || '') ? comma : '')
  ).join('');
  // Preserve quoted content and links. A single deliberate pause is fine;
  // extra ellipses in the same generated reply become ordinary spacing.
  const previous = typeof options.previousReply === 'string' ? options.previousReply : '';
  let pauses = previous.split(protectedText).some((part, i) => i % 2 === 0 && /(?:\.{3,}|…+|(?:\.\s){2,}\.)/.test(part)) ? 1 : 0;
  const result = withoutCommas.split(protectedText).map((part, i) => i % 2 ? part :
    part.replace(/(?:\.{3,}|…{1,}|(?:\.\s){2,}\.)/g, (match, offset, source) => {
      if (!source.slice(0, offset).trim() && pauses === 0) return '';
      if (++pauses === 1) return match;
      return /\s/.test(source[offset - 1] || '') || /\s/.test(source[offset + match.length] || '') || offset + match.length === source.length ? '' : ' ';
    })
  ).join('');
  return result.trim() ? result : withoutCommas;
};
