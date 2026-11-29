const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const root = path.resolve(__dirname, '../..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'azit-bandit-test-'));
const sqlitePath = path.join(dir, 'test.sqlite');

(async () => {
  let dbService;
  try {
    process.env.SQLITE_FILE = sqlitePath;
    dbService = require('../services/dbService');
    const characterService = require('../services/characterService');

    // 1. DDL 및 기본 레코드 기록 테스트
    dbService.recordMatchRecommendation('user_1', 'p_0001', 'popular_exploitation', true);
    dbService.recordMatchRecommendation('user_1', 'p_0002', 'popular_exploitation', true);
    dbService.recordMatchRecommendation('user_1', 'p_0003', 'popular_exploitation', true);
    dbService.recordMatchRecommendation('user_1', 'p_0004', 'popular_exploitation', true);
    dbService.recordMatchRecommendation('user_1', 'p_0005', 'popular_exploitation', true);
    dbService.recordMatchRecommendation('user_1', 'p_0006', 'popular_exploitation', true);
    dbService.recordMatchRecommendation('user_1', 'p_0007', 'popular_exploitation', true);
    dbService.recordMatchRecommendation('user_1', 'p_0008', 'cold_exploration', true);
    dbService.recordMatchRecommendation('user_1', 'p_0009', 'cold_exploration', true);
    dbService.recordMatchRecommendation('user_1', 'p_0010', 'cold_exploration', true);

    const stats = dbService.getMatchingBanditStats(30);
    assert.equal(stats.total, 10);
    assert.equal(stats.popular, 7);
    assert.equal(stats.cold, 3);
    assert.equal(stats.popularRatio, 70.0);
    assert.equal(stats.coldRatio, 30.0);

    dbService.recordMatchRecommendation('user_1', 'p_0011', 'random', true);
    const updated=dbService.getMatchingBanditStats(30);
    assert.equal(updated.total,11);
    assert.equal(updated.random,1);
    assert.equal(updated.popular,7);
    assert.equal(updated.cold,3);
    assert.equal(characterService.findMatch({ gender:'female' }, [])._matchMode,'random');
    console.log('PASS historical recommendation counts and random matching records');

  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    try {
      dbService?.close?.();
    } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
