/**
 * MongoDB URI 詳細診斷工具
 * 檢查 URI 格式、特殊字符等問題
 */

require('dotenv').config({ path: '.env.local' });

const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) {
  console.log('❌ MONGODB_URI 未設定');
  process.exit(1);
}

console.log('\n🔍 MongoDB URI 詳細診斷\n');
console.log('='.repeat(60));

// 解析 URI
console.log('\n1️⃣  URI 結構分析:');
console.log('   ' + mongoUri.replace(/:[^:@]+@/, ':****@'));

try {
  // 解析 MongoDB URI
  const uriPattern = /^mongodb(\+srv)?:\/\/([^:]+):([^@]+)@([^\/]+)\/?(.*?)(\?.*)?$/;
  const match = mongoUri.match(uriPattern);

  if (!match) {
    console.log('❌ URI 格式無法解析');
    process.exit(1);
  }

  const [, protocol, username, password, host, database, query] = match;

  console.log('\n2️⃣  解析結果:');
  console.log(`   協議: ${protocol ? 'mongodb+srv' : 'mongodb'}`);
  console.log(`   用戶名: ${username}`);
  console.log(`   密碼長度: ${password.length} 字符`);
  console.log(`   主機: ${host}`);
  console.log(`   資料庫: ${database || '(未指定，將使用預設資料庫)'}`);
  console.log(`   查詢參數: ${query || '(無)'}`);

  // 檢查密碼中的特殊字符
  console.log('\n3️⃣  密碼特殊字符檢查:');
  const specialChars = {
    '@': '%40',
    '#': '%23',
    '%': '%25',
    '&': '%26',
    '+': '%2B',
    '=': '%3D',
    '?': '%3F',
    '/': '%2F',
    ':': '%3A',
    ' ': '%20',
  };

  let hasSpecialChars = false;
  let encodedPassword = password;
  const foundChars = [];

  for (const [char, encoded] of Object.entries(specialChars)) {
    if (password.includes(char)) {
      hasSpecialChars = true;
      foundChars.push({ char, encoded, count: (password.match(new RegExp(char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length });
      encodedPassword = encodedPassword.replace(new RegExp(char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), encoded);
    }
  }

  if (hasSpecialChars) {
    console.log('   ⚠️  發現特殊字符:');
    foundChars.forEach(({ char, encoded, count }) => {
      console.log(`      "${char}" (出現 ${count} 次) → 應編碼為 "${encoded}"`);
    });
    console.log('\n   💡 修正後的密碼部分:');
    console.log(`      原始: ${password.substring(0, 20)}${password.length > 20 ? '...' : ''}`);
    console.log(`      編碼: ${encodedPassword.substring(0, 20)}${encodedPassword.length > 20 ? '...' : ''}`);
    console.log('\n   📝 修正後的完整 URI:');
    const correctedUri = mongoUri.replace(`:${password}@`, `:${encodedPassword}@`);
    console.log('      ' + correctedUri.replace(/:[^:@]+@/, ':****@'));
  } else {
    console.log('   ✅ 密碼中沒有需要編碼的特殊字符');
  }

  // 檢查資料庫名稱
  console.log('\n4️⃣  資料庫名稱檢查:');
  if (!database || database.trim() === '') {
    console.log('   ⚠️  未指定資料庫名稱');
    console.log('   💡 建議在 URI 中添加資料庫名稱，例如:');
    console.log(`      mongodb+srv://${username}:****@${host}/tab-organizer?retryWrites=true&w=majority`);
  } else {
    console.log(`   ✅ 資料庫名稱: ${database}`);
  }

  // 檢查查詢參數
  console.log('\n5️⃣  查詢參數檢查:');
  if (query) {
    const params = new URLSearchParams(query.substring(1));
    console.log('   參數:');
    for (const [key, value] of params.entries()) {
      console.log(`     ${key} = ${value}`);
    }
    
    if (!params.has('retryWrites') || params.get('retryWrites') !== 'true') {
      console.log('   ⚠️  建議添加 retryWrites=true');
    }
    if (!params.has('w') || params.get('w') !== 'majority') {
      console.log('   ⚠️  建議添加 w=majority');
    }
  } else {
    console.log('   ⚠️  沒有查詢參數');
    console.log('   💡 建議添加: ?retryWrites=true&w=majority');
  }

  // 總結
  console.log('\n' + '='.repeat(60));
  console.log('\n📋 診斷總結:\n');

  const issues = [];
  const suggestions = [];

  if (hasSpecialChars) {
    issues.push('密碼包含特殊字符，需要 URL 編碼');
    suggestions.push('使用編碼後的密碼更新 .env.local 中的 MONGODB_URI');
  }

  if (!database || database.trim() === '') {
    suggestions.push('在 URI 中添加資料庫名稱（例如: /tab-organizer）');
  }

  if (!query || !query.includes('retryWrites=true')) {
    suggestions.push('添加查詢參數 ?retryWrites=true&w=majority');
  }

  if (issues.length === 0 && suggestions.length === 0) {
    console.log('✅ URI 格式看起來正確');
    console.log('   如果仍然無法連接，請檢查:');
    console.log('   1. MongoDB Atlas 中的用戶名和密碼是否正確');
    console.log('   2. 用戶是否有正確的權限');
    console.log('   3. IP 白名單是否已設定');
  } else {
    if (issues.length > 0) {
      console.log('⚠️  發現問題:');
      issues.forEach(issue => console.log(`   - ${issue}`));
    }
    if (suggestions.length > 0) {
      console.log('\n💡 建議:');
      suggestions.forEach(suggestion => console.log(`   - ${suggestion}`));
    }
  }

  // 如果發現特殊字符，提供修正後的 URI
  if (hasSpecialChars) {
    console.log('\n📝 修正後的 URI (請更新到 .env.local):');
    const correctedUri = mongoUri.replace(`:${password}@`, `:${encodedPassword}@`);
    console.log(`\nMONGODB_URI=${correctedUri}\n`);
  }

} catch (error) {
  console.error('❌ 診斷過程出錯:', error.message);
  process.exit(1);
}
