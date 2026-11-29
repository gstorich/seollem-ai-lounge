'use strict';
const assert = require('node:assert/strict');
const reaction = require('../services/contextReaction');

const user = content => ({ role: 'user', content });
const character = content => ({ role: 'assistant', content });

const rest = [character('저는 집에서 쉬었어요'), user('결혼식 갔다오느라고 못ㅅ휨')];
assert.equal(reaction.ordinaryEvent(rest), 'rest');
assert.match(reaction.directEventReply('rest', rest, false), /못 쉬셨/u);
assert.equal(reaction.overstatesEvent('rest', '발은 괜찮아요? 축의금까지 고생하셨네요.', rest), true);
assert.equal(reaction.overstatesEvent('rest', '다녀오느라 못 쉬셨군요.', rest), false);

const ceremony = [user('결혼식 다녀왔어요'), character('어땠어요?'), user('축의금 내고 축하해 주고 왔어요')];
assert.equal(reaction.ordinaryEvent(ceremony), 'congratulations');
assert.equal(reaction.overstatesEvent('congratulations', '축하해 주고 오셨군요.', ceremony), false);
assert.equal(reaction.overstatesEvent('congratulations', '축의금까지 내느라 고생하셨겠어요.', ceremony), true);
assert.equal(reaction.overstatesEvent('congratulations', '축의금에 축하까지 하루가 꽤 분주했겠네요.', ceremony), true);
assert.equal(reaction.overstatesEvent('congratulations', '축가는 누가 불렀어요?', ceremony), true);
assert.equal(reaction.overstatesEvent('congratulations', '챙길 게 많고 왠지 허전했겠어요.', ceremony), true);
assert.equal(reaction.overstatesEvent('congratulations', '축하까지 하고 오면 은근히 진이 빠지죠.', ceremony), true);
assert.equal(reaction.overstatesEvent('congratulations', '제 역할은 다 하신 셈이네요.', ceremony), true);

const duty = [user('친척 결혼식이라 안 갈 수가 없어서 다녀왔어요')];
assert.equal(reaction.ordinaryEvent(duty), 'duty');
assert.match(reaction.eventFallback('duty', true), /안 가기도/u);
assert.equal(reaction.overstatesEvent('duty', '그런 자리는 마음 편히 있기도 어렵죠.', duty), true);
assert.equal(reaction.overstatesEvent('duty', '친척 결혼식이면 마음이 좀 복잡하셨겠네요.', duty), true);
assert.equal(reaction.ordinaryEvent([...rest, character('고생하셨겠어요'), user('고생까진 아니고 좀 시간이 아깝긴 하네요')]), 'time');
assert.equal(reaction.ordinaryEvent([user('동창회 다녀왔는데 시간이 좀 아까웠어요')]), 'time');
assert.equal(reaction.ordinaryEvent([user('결혼식에서 오래 서 있었더니 발이 아파요')]), null);
assert.equal(reaction.ordinaryEvent([user('가족 모임 다녀왔는데 몸이 너무 피곤해요')]), null);
assert.equal(reaction.ordinaryEvent([user('가족 모임에 다녀왔는데 하루가 분주했어요')]), null);
assert.equal(reaction.ordinaryEvent([user('결혼식 축의금 얼마가 적당해요?')]), null);
assert.equal(reaction.ordinaryEvent([character('결혼식에 갔다 왔어요'), user('그래도 축하하러 간 거네요')]), null);
assert.equal(reaction.ordinaryEvent([...rest, character('어땠어요?'), user('오늘 산책 갔다가 발이 아파요')]), null);
console.log('PASS: social obligations, ceremony details, and explicit fatigue are handled separately');
