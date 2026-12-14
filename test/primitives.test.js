/**
 * Self-checking assertions for analytics primitives & leaderboard rankings
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { computePrimitives, computeMetaSEOPrimitives, median, standardDeviation } = require('../lib/primitives');

console.log('[*] Running Pluc-Insta primitive calculations unit tests...');

// 1. Math unit assertions
assert.strictEqual(median([1, 2, 3, 4, 5]), 3, 'Median odd failed');
assert.strictEqual(median([1, 2, 3, 4]), 2.5, 'Median even failed');
assert.strictEqual(median([]), 0, 'Median empty failed');

const sd = standardDeviation([10, 10, 10, 10]);
assert.strictEqual(sd, 0, 'Standard deviation of identical values must be 0');

// 2. Integration assertion with real pluctv dataset
const dataPath = path.join(__dirname, '..', 'data', 'instagram.json');
assert.ok(fs.existsSync(dataPath), 'data/instagram.json must exist');

const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const handle = 'valuenetworkventures';
assert.ok(data.accounts && data.accounts[handle], `${handle} account must be present`);

const vnv = data.accounts[handle];
assert.ok(Array.isArray(vnv.posts) && vnv.posts.length > 0, `${handle} must have harvested posts`);

const primitives = computePrimitives(vnv, data.accounts);

// Check summary primitives
assert.strictEqual(primitives.handle, handle);
assert.strictEqual(primitives.summary.totalPosts, vnv.posts.length);
assert.ok(primitives.summary.totalViews > 0, 'Total views must be positive');
assert.ok(primitives.summary.avgER > 0, 'Average engagement rate must be positive');
assert.ok(primitives.summary.postsPerDay > 0, 'Posts per day must be calculated');

console.log(`[✓] VNV analyzed: ${primitives.summary.totalPosts} posts | ${primitives.summary.totalViews.toLocaleString()} views | ${primitives.summary.avgER}% avg ER | ${primitives.summary.postsPerDay} posts/day`);
process.exit(0);
