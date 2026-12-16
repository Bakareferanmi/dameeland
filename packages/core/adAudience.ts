/**
 * Who an ad request is for. Google needs to know when a viewer is a child or a teenager so it
 * stops personalised ads, so anyone under 18 (or whose age we do not know) is never treated as an adult.
 * `dob` is the account's date of birth as YYYY-MM-DD.
 */
export type AdAudience='adult'|'teen'|'child'

export function adAudience(dob:string|undefined,now=new Date()):AdAudience{
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(dob??'')
  if(!match)return 'teen'
  const [year,month,day]=[Number(match[1]),Number(match[2]),Number(match[3])]
  if(month<1||month>12||day<1||day>31)return 'teen'
  let age=now.getFullYear()-year
  const beforeBirthday=now.getMonth()+1<month||now.getMonth()+1===month&&now.getDate()<day
  if(beforeBirthday)age-=1
  if(age<0||age>120)return 'teen'
  if(age<13)return 'child'
  if(age<18)return 'teen'
  return 'adult'
}
