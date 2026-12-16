import {test} from 'node:test'
import assert from 'node:assert/strict'
import {adAudience} from '../packages/core/adAudience.ts'

const today=new Date(2026,11,16)
test('adults get normal ads only from their 18th birthday',()=>{
  assert.equal(adAudience('2008-12-16',today),'adult')
  assert.equal(adAudience('2008-12-17',today),'teen')
  assert.equal(adAudience('1990-05-01',today),'adult')
})
test('13 to 17 is teen and under 13 is child',()=>{
  assert.equal(adAudience('2013-12-16',today),'teen')
  assert.equal(adAudience('2013-12-17',today),'child')
  assert.equal(adAudience('2020-01-01',today),'child')
})
test('a missing, malformed or impossible date of birth is never treated as an adult',()=>{
  for(const value of [undefined,'','not a date','2008-13-01','2008-00-10','2008-05-00','2999-01-01','1800-01-01'])assert.equal(adAudience(value,today),'teen',String(value))
})
