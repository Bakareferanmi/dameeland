export const themes = {
  light: { bg:'#FAF8FF', card:'#FFFFFF', border:'#E2DBF5', text:'#1B1233', muted:'#5A5274', purple:'#6A35F0', deep:'#4F25D6', ink:'#4F25D6', chip:'#EEE8FC' },
  dark: { bg:'#120D1F', card:'#1D1630', border:'#2E2548', text:'#F4F0FF', muted:'#A99FC6', purple:'#7C4DFF', deep:'#4F25D6', ink:'#C9B8FF', chip:'#2E2548' },
}
export const lime = '#C8F53F'
export const danger = '#D13438'
export type Theme = keyof typeof themes
export type Role = 'student' | 'tech'
export const usernameHint = 'Use 3–24 letters, numbers or underscores.'
export const normalizeUsername = (value:string) => value.trim().toLowerCase()
export const validUsername = (value:string) => /^[a-z0-9_]{3,24}$/.test(value)
/** @username tags in posts and comments. The same rule runs on the server (to notify people) and in the app (to highlight them). */
export const mentionPattern = /(^|[^\w@])@([a-zA-Z0-9_]{3,24})(?![\w@])/g
export const extractMentions = (body:string) => [...new Set([...body.matchAll(mentionPattern)].map(match=>match[2].toLowerCase()))].slice(0,10)
export const maxPostAuthors = 3
/** True when the person wrote the post or has accepted an invite to co-author it. */
// Converts a base64url VAPID public key into the bytes the browser's push subscription needs.
export const vapidBytes=(value:string)=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4)),char=>char.charCodeAt(0))
export const isPostBy = (post:Post,personId:string) => post.author.id===personId || !!post.coAuthors?.some(entry=>entry.status==='accepted'&&entry.person.id===personId)
export const messageReactionEmojis = ['❤️','😂','😮','😢','👍','🔥'] as const
export const capitalizeName = (value:string) => value.replace(/^(\s*)(\p{L})/u,(_,space:string,letter:string)=>space+letter.toUpperCase())
const pad=(value:number)=>String(value).padStart(2,'0')
/** Month and day only (MM-DD). The birth year is never shown to other people. */
export function monthDay(date:Date){return pad(date.getMonth()+1)+'-'+pad(date.getDate())}
/** True for a real, past YYYY-MM-DD date from 1900 on. A day of slack covers timezones ahead of UTC. */
export function validBirthDate(value:unknown,at=Date.now()):value is string{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false
  const [year,month,day]=value.split('-').map(Number)
  const date=new Date(Date.UTC(year,month-1,day))
  return year>=1900&&date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day&&date.getTime()<=at+86400000
}
/** Is it this person's birthday on the given local date? Feb 29 birthdays are celebrated on Feb 28 in non-leap years. */
export function birthdayToday(birthday:string|undefined,at=new Date()){
  if(!birthday)return false
  if(birthday===monthDay(at))return true
  const leap=(year:number)=>year%4===0&&(year%100!==0||year%400===0)
  return birthday==='02-29'&&!leap(at.getFullYear())&&monthDay(at)==='02-28'
}
export type BirthdayEntry = {person:Person;wished:boolean;daysUntil?:number}
export type Person = {id:string; name:string; initials:string; role:Role; color:string; detail:string; verified?:boolean; teacher?:boolean; group?:boolean; birthday?:string; dob?:string; avatar?:string; cover?:string; username?:string; bio?:string}
export type Viewer = Person & {isAdmin?:boolean;usernameNextChangeAt?:string;searchPublic?:boolean}
export type AdminAccount = {person:Person;email:string;created:number|null;independentlyVerified:boolean;inviteCount:number}
export type AdminActivity = {id:string;name:string;kind:'signup'|'post'|'comment';created:number;excerpt?:string}
export type AdminDay = {day:string;signups:number;posts:number;comments:number;likes:number;reposts:number;messages:number}
export type AdminOverview = {
  series:AdminDay[];updatedAt:number;
  users:number;newUsers:number;activeUsers:number;techUsers:number;verifiedUsers:number;teacherUsers:number;
  posts:number;comments:number;likes:number;reposts:number;follows:number;messages:number;
  activity:AdminActivity[];
}
export const storyLifetime = 12*60*60*1000
export const verifiedStoryLifetime = 18*60*60*1000
export const storyLimit = 1
export const verifiedStoryLimit = 5
export const storyVideoLimit = 10
export const verifiedStoryVideoLimit = 20
/** Peek videos: seconds allowed for everyone, and for verified accounts. The 25 MB upload limit is the same as posts. */
export const peekVideoLimit = 30
export const verifiedPeekVideoLimit = 60
export const peekCaptionMax = 300
export const peekReportReasons = ['spam','inappropriate','harassment','other'] as const
export type PeekReportReason = typeof peekReportReasons[number]
export type Peek = {id:string; author:Person; caption:string; video:string; duration:number; createdAt:number; time:string; likes:number; liked:boolean; comments:number}
export type PeekPage = {items:Peek[]; next:string|null}
export type PeekComment = {id:string; author:Person; body:string; createdAt:number; time:string; parentId?:string; replyTo?:string; likes:number; liked:boolean}
export const teacherGold = '#E5A100'
export type Story = {id:string;text:string;image?:string;video?:string;kind?:'image'|'video';background?:string;created:string;expires:string;likes?:number;liked?:boolean;viewed?:boolean}
export type StoryGroup = {author:Person;stories:Story[]}
export type AdminAccounts = {accounts:AdminAccount[];nextCursor:string|null}
export type FollowListKind = 'followers'|'following'
export type FollowPage = {people:Person[]; nextCursor:string|null}
export type FollowStats = {followers:number; following:number; followedByViewer:boolean;followsViewer:boolean}
export type QuotedPost = {id:string; unavailable?:boolean; author?:Person; body?:string; kind?:'image'|'video'; media?:string; time?:string}
export type PostCoAuthor = {person:Person; status:'pending'|'accepted'}
export type Post = {id:string; author:Person; body:string; likes:number; liked:boolean; comments:number; reposts:number; reposted:boolean; time:string; createdAt?:number; editedAt?:string; kind?:'image'|'video'; media?:string; searchPublic?:boolean; articleId?:string; article?:{id:string;title:string;summary:string;excerpt:string;minutes:number}; quote?:QuotedPost; coAuthors?:PostCoAuthor[]; coAuthorInvite?:boolean}
export const commentGifs = {cheer:'Cheer',sparkle:'Sparkle',highfive:'High five'} as const
export const commentStickers = {
  nice:{label:'Nice!',emoji:'✨'},
  smart:{label:'Big brain',emoji:'🧠'},
  done:{label:'You got this',emoji:'💪'},
  laugh:{label:'Too funny',emoji:'😂'},
} as const
export type CommentAttachment =
  | {kind:'image';url:string}
  | {kind:'gif';id:keyof typeof commentGifs}
  | {kind:'sticker';id:keyof typeof commentStickers}
export type MessageReply = {id:string; authorName:string; body:string; kind?:'image'|'video'|'audio'; deleted?:boolean}
export type MessageReaction = {userId:string; emoji:string}
export type Note = {id:string; clientId?:string; pending?:boolean; author:Person; body:string; attachment?:CommentAttachment;chatMedia?:{kind:'image'|'video'|'audio';url:string};parentId?:string;replyTo?:string;reply?:MessageReply;reactions?:MessageReaction[];likes?:number;liked?:boolean;readAt?:string;createdAt?:string;editedAt?:string;viewOnce?:{kind:'image'|'video';opened:boolean;canOpen:boolean};call?:{id:string;video:boolean;outcome:'completed'|'missed'|'declined';durationSeconds:number}}
export const me:Person = {id:'you',name:'You',initials:'YO',role:'student',color:lime,detail:'Student'}
export const people:Person[] = [
  {id:'ada',username:'ada',name:'Ada O.',initials:'AO',role:'student',color:'#FFD9B8',detail:'SS2 · Student',verified:true},
  {id:'tobi',username:'tobi',name:'Tobi A.',initials:'TB',role:'tech',color:'#CFE8FF',detail:'Tech · Code Club',verified:true,birthday:monthDay(new Date())},
  {id:'zee',username:'zee',name:'Zee K.',initials:'ZK',role:'student',color:'#FFE9A8',detail:'Student'},
  {id:'bello',username:'bello',name:'Mr. Bello',initials:'MB',role:'student',color:'#E9E0FF',detail:'Maths teacher',teacher:true},
  {id:'code',name:'Code Club',initials:'CC',role:'tech',color:lime,detail:'Tech · School club',verified:true,group:true},
  {id:'maths',name:'SS2 Maths Club',initials:'SS',role:'tech',color:'#FFD6E8',detail:'Group · 24 members',group:true},
  {id:'squad',name:'JS Study Squad',initials:'JS',role:'tech',color:'#FFE9A8',detail:'Group · 112 members',group:true},
]
export const initialPosts:Post[] = [
  {id:'quadratics',author:people[0],body:'Finally cracked quadratic equations! Made a one-page cheat sheet for the class.',kind:'image',likes:128,comments:14,reposts:6,liked:false,reposted:false,time:'2h'},
  {id:'weather',author:people[4],body:'Build a tiny weather app in 40 seconds.',kind:'video',likes:340,comments:32,reposts:41,liked:false,reposted:false,time:'5h'},
]
export const initialComments:Note[] = [
  {id:'teacher',author:people[3],body:'Great work Ada. Share this with the whole class.'},
  {id:'classmate',author:people[1],body:'The factorising tip saved me on the last test.'},
]
export const slides = [
  {title:'Hang out. Learn. Have fun.',description:'Chat with friends, share your day, study together and play games.',post:'Quiz night at 7, who is in?',action:'Count me in!',likes:24,tilt:'-4deg'},
  {title:'Your crew, your space',description:'Make groups for your class, club or team and keep the fun going.',post:'New study group for SS2. Join us after school!',action:'Join',likes:18,tilt:'3deg'},
  {title:'Play and win',description:'Take on quizzes and games with friends and earn badges.',post:'Won my first Word Sprint game today!',action:'Congrats!',likes:52,tilt:'-3deg'},
]
export const questions = [
  {text:'What is x if 2x + 6 = 14?',options:['3','4','5','7'],answer:1},
  {text:'Which of these is a prime number?',options:['21','27','29','33'],answer:2},
  {text:'What is 3² + 4²?',options:['12','25','49','7'],answer:1},
]
export const initialChats:Record<string,Note[]> = {
  ada:[{id:'m1',author:people[0],body:'Did you see the maths cheat sheet I posted?'},{id:'m2',author:me,body:'Yes! The quadratic part is so clear'}],
  maths:[{id:'m3',author:people[1],body:'Quiz is on Friday!'}],
  code:[{id:'m4',author:people[4],body:'We’re meeting after school on Friday.'}],
}
export const initials = (name:string) => name.trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join('')
export class ApiError extends Error {
  constructor(message:string,readonly status:number){super(message);this.name='ApiError'}
}

// Turns any error into a short sentence a student would understand. Server messages are already written for people and pass through;
// network failures, browser permission errors and code-level exceptions are replaced so nobody sees "Failed to fetch" or a stack trace.
const statusMessages:Record<number,string>={
  400:'That didn’t go through. Please check what you entered and try again.',
  401:'Your session has expired. Please log in again.',
  403:'You don’t have permission to do that.',
  404:'We couldn’t find that. It may have been removed.',
  408:'That took too long. Please try again.',
  409:'That changed while you were working. Refresh and try again.',
  413:'That file is too large. Try a smaller one.',
  429:'You’re going a little fast. Wait a moment and try again.',
}
export const friendlyStatus=(status:number)=>statusMessages[status]??(status>=500?'We’re having a problem on our side. Please try again in a moment.':'Something went wrong. Please try again.')
const technical=/typeerror|referenceerror|syntaxerror|rangeerror|domexception|undefined|\bnull\b|\bnan\b|unexpected token|\bjson\b|cannot read|is not a function|is not defined|is not iterable|\bat \S+:\d+|\n|:\d+:\d+|econn|enotfound|etimedout|failed to fetch|load failed|networkerror|network request failed|\bfetch\b|status code|\bhttp \d{3}\b|exception|errno|stack|0x[0-9a-f]{2,}|\bsdp\b|\bice\b|websocket|\bxhr\b|cors/i
export function friendlyMessage(error:unknown,fallback='Something went wrong. Please try again.'):string{
  if(error instanceof ApiError){
    // Messages that name a code-level problem (an unknown action, an invalid request) are replaced; the rest were written for people.
    return !error.message||technical.test(error.message)?friendlyStatus(error.status):error.message
  }
  const name=(error as {name?:string}|null)?.name
  const text=error instanceof Error?error.message:typeof error==='string'?error:''
  if(name==='NotAllowedError'||name==='PermissionDeniedError'||name==='SecurityError')return 'Permission was blocked. Allow access in your browser or phone settings, then try again.'
  if(name==='NotFoundError'||name==='DevicesNotFoundError'||name==='OverconstrainedError')return 'We couldn’t find a camera or microphone on this device.'
  if(name==='NotReadableError'||name==='TrackStartError')return 'Your camera or microphone is being used by another app. Close it and try again.'
  if(name==='QuotaExceededError')return 'Your device is out of storage space. Free some up and try again.'
  if(name==='NotSupportedError')return 'This isn’t supported on your device or browser.'
  if(name==='AbortError'||name==='TimeoutError')return 'That took too long. Please try again.'
  if(typeof navigator!=='undefined'&&navigator.onLine===false)return 'You’re offline. Check your connection and try again.'
  if(name==='TypeError'&&/fetch|network|load failed/i.test(text))return 'We couldn’t reach dameen. Check your internet connection and try again.'
  // Messages the app itself wrote are short plain sentences. Anything long or code-like is replaced.
  if(!text||text.length>160||technical.test(text))return fallback
  return text
}

export async function api<T>(base:string,path:string,options:RequestInit={},token?:string):Promise<T>{
  const headers = new Headers(options.headers)
  if(typeof options.body === 'string') headers.set('Content-Type','application/json')
  if(token) headers.set('Authorization','Bearer '+token)
  const response = await fetch(base.replace(/\/$/,'')+'/api'+path,{...options,headers})
  if(!response.ok){
    const result=await response.json().catch(()=>null) as {error?:string}|null
    throw new ApiError(result?.error ?? friendlyStatus(response.status),response.status)
  }
  const result=await response.json()
  return result as unknown as T
}

export {lessons,dailyLesson,lessonsFor,subjects,passMark,practiceTopics,practiceSession,practiceSessionSize,practiceQuestion,practicePool,isSubject,shuffled,type Subject,type Lesson,type Question,type PracticeQuestion,type PracticeTopic} from './learningCatalog'

