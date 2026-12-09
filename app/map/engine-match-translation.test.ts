import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import zh from "@/messages/zh.json";
import es from "@/messages/es.json";
import { readableEngineText, translateEngineText } from "@/messages/engine";

/** [English from lib/, Chinese, Spanish]: one or more cases for every rule in messages/engine-match.ts. */
const CASES: [string, string, string][] = [
  // lib/eligibility explanations and confirmations
  ["This can't be checked automatically (for example, it needs an interview, a recommendation or a manual review by the organizer).",
    "这一项无法自动核对（例如需要面试、推荐，或由主办方人工审核）。",
    "Esto no se puede comprobar automáticamente (por ejemplo, requiere una entrevista, una recomendación o una revisión manual del organizador)."],
  ['Confirm with the organizer (or check it yourself), using the official text: "Web-connected device.".',
    "请根据官方原文向主办方确认（或自己核对）：“Web-connected device.”。",
    'Confírmalo con el organizador (o compruébalo tú), usando el texto oficial: "Web-connected device.".'],
  ['Confirm with the organizer, using the official text: "Open to all".',
    "请根据官方原文向主办方确认：“Open to all”。",
    'Confírmalo con el organizador, usando el texto oficial: "Open to all".'],
  ['Add your citizenship / legal residency to your profile first. Still unsure? Confirm with the organizer using the official text: "U.S. citizen".',
    "请先在档案里填写你的国籍或合法居留身份。还不确定？请根据官方原文向主办方确认：“U.S. citizen”。",
    'Primero añade tu ciudadanía o residencia legal a tu perfil. ¿Sigues con dudas? Confírmalo con el organizador usando el texto oficial: "U.S. citizen".'],
  ['Add your status to your profile first. Still unsure? Confirm with the organizer using the official text: "High school student".',
    "请先在档案里填写你的身份。还不确定？请根据官方原文向主办方确认：“High school student”。",
    'Primero añade tu situación a tu perfil. ¿Sigues con dudas? Confírmalo con el organizador usando el texto oficial: "High school student".'],
  ['Confirm with the organizer which date age is counted on, using the official text: "Ages 14-18".',
    "请根据官方原文向主办方确认年龄按哪一天计算：“Ages 14-18”。",
    'Confirma con el organizador en qué fecha se cuenta la edad, usando el texto oficial: "Ages 14-18".'],
  ['Confirm with the organizer which date age is counted on and whether you qualify, using the official text: "Ages 14-18".',
    "请根据官方原文向主办方确认年龄按哪一天计算，以及你是否符合：“Ages 14-18”。",
    'Confirma con el organizador en qué fecha se cuenta la edad y si cumples el requisito, usando el texto oficial: "Ages 14-18".'],
  ['The result depends on your birthday. Confirm with the organizer which date age is counted on and whether you qualify, using the official text: "Ages 14-18".',
    "结果取决于你的生日。请根据官方原文向主办方确认年龄按哪一天计算，以及你是否符合：“Ages 14-18”。",
    'El resultado depende de tu cumpleaños. Confirma con el organizador en qué fecha se cuenta la edad y si cumples el requisito, usando el texto oficial: "Ages 14-18".'],
  ['This depends on a date calculation. Confirm with the organizer whether you meet the age rule on 2027-06-01, using the official text: "Ages 14-18".',
    "这取决于日期计算。请根据官方原文向主办方确认你在 2027-06-01 是否符合年龄规定：“Ages 14-18”。",
    'Esto depende de un cálculo de fechas. Confirma con el organizador si cumples la regla de edad el 2027-06-01, usando el texto oficial: "Ages 14-18".'],
  ["Your profile says your country is US, which is in the required list (US). Meets it.",
    "你的档案写的国家是 US，在要求的名单里（US）。符合。",
    "Tu perfil indica que tu país es US, que está en la lista requerida (US). Lo cumples."],
  ["Your profile says your location is US OH; required state / province: TX. Does not meet it.",
    "你的档案写的所在地是 US OH；要求的州或省：TX。不符合。",
    "Tu perfil indica que tu ubicación es US OH; estado o provincia requeridos: TX. No lo cumples."],
  ["Your country matches, but this also requires state / province TX, and your profile has no state / province, so we can't tell.",
    "你的国家符合，但这一项还要求州或省为 TX，而你的档案没有填写州或省，所以无法判断。",
    "Tu país coincide, pero esto también requiere el estado o provincia TX, y tu perfil no tiene estado ni provincia, así que no podemos saberlo."],

  // lib/reachability summaries
  ['Not reachable right now: you don\'t meet the hard requirement "High school senior".',
    "目前不可达：你不满足硬性要求“High school senior”。",
    'Por ahora no es accesible: no cumples el requisito obligatorio "High school senior".'],
  ["Not reachable right now: Transportation barrier: this is in person / hybrid, and your transportation is limited. (plus 1 more unresolved barrier)",
    "目前不可达：交通障碍：这是线下或混合形式，而你的交通条件有限。（另有 1 个未解决的障碍）",
    "Por ahora no es accesible: obstáculo de transporte: es presencial o híbrido, y tu transporte es limitado. (y 1 obstáculo más sin resolver)"],
  ["Not reachable right now: Needs a webcam, which is not in your profile. (plus 2 more unresolved barriers)",
    "目前不可达：需要网络摄像头，但你的档案里没有。（另有 2 个未解决的障碍）",
    "Por ahora no es accesible: necesita una cámara web, que no está en tu perfil. (y 2 obstáculos más sin resolver)"],
  ['We can\'t tell yet if this is reachable. eligibility to confirm with the organizer: "A", "B"; missing info: the official fee (not clear on the website), today\'s date.',
    "目前还无法判断是否可达。需要向主办方确认的资格：“A”、“B”；缺少的信息：官方费用（网站上没有说清楚）、今天的日期。",
    'Todavía no podemos saber si es accesible. Requisitos que hay que confirmar con el organizador: "A", "B"; información que falta: la cuota oficial (no está clara en el sitio web), la fecha de hoy.'],
  ["We can't tell yet if this is reachable. missing info: weekly hours needed during the program (not clear on the website).",
    "目前还无法判断是否可达。缺少的信息：项目期间每周需要的小时数（网站上没有说清楚）。",
    "Todavía no podemos saber si es accesible. Información que falta: las horas semanales que requiere el programa (no está claro en el sitio web)."],
  ['The deadline is today. We can\'t tell whether there is still time: check the exact closing time and time zone on the official page. Also: eligibility to confirm with the organizer: "A".',
    "今天是截止日期。无法确定是否仍来得及，请在官网确认具体截止时间和时区。此外，需要向主办方确认的资格：“A”。",
    'La fecha límite es hoy. No sabemos si aún hay tiempo: consulta la hora exacta de cierre y la zona horaria en la página oficial. Además: requisitos que hay que confirmar con el organizador: "A".'],
  ["Based on current info, this is realistically doable. Reachable does not mean admitted.",
    "根据目前的信息，这是现实可行的。可达不等于被录取。",
    "Según la información actual, es realista para ti. Que sea accesible no significa que te vayan a admitir."],
  ["Based on current info, this is realistically doable (1 barrier resolved by approved support). Reachable does not mean admitted.",
    "根据目前的信息，这是现实可行的（已批准的支持解决了 1 个障碍）。可达不等于被录取。",
    "Según la información actual, es realista para ti (1 obstáculo resuelto con apoyo aprobado). Que sea accesible no significa que te vayan a admitir."],
  ["Based on current info, this is realistically doable (2 barriers resolved by approved support). Reachable does not mean admitted.",
    "根据目前的信息，这是现实可行的（已批准的支持解决了 2 个障碍）。可达不等于被录取。",
    "Según la información actual, es realista para ti (2 obstáculos resueltos con apoyo aprobado). Que sea accesible no significa que te vayan a admitir."],

  // lib/reachability barrier descriptions
  ["Needs reliable home internet, which is not in your profile.", "需要稳定的家庭网络，但你的档案里没有。", "Necesita internet fiable en casa, que no está en tu perfil."],
  ["The official fee is not clear. Required prep alone costs about $60, over your budget of $30; you are short at least $30 (the official fee is not clear, so the real cost may be higher).",
    "官方费用不清楚。仅必需的准备就大约需要 $60，超出你的预算 $30；你至少还差 $30（官方费用不清楚，所以实际费用可能更高）。",
    "La cuota oficial no está clara. Solo la preparación obligatoria cuesta aproximadamente $60, más que tu presupuesto de $30; la diferencia es de al menos $30 (la cuota oficial no está clara, así que el coste real puede ser mayor)."],
  ["The official fee is not clear. Required prep alone costs about $60, over your budget of $30; after the approved waiver of $10, you are short at least $20 (the official fee is not clear, so the real cost may be higher).",
    "官方费用不清楚。仅必需的准备就大约需要 $60，超出你的预算 $30；扣除已批准的 $10 减免后，你至少还差 $20（官方费用不清楚，所以实际费用可能更高）。",
    "La cuota oficial no está clara. Solo la preparación obligatoria cuesta aproximadamente $60, más que tu presupuesto de $30; tras la exención aprobada de $10, la diferencia es de al menos $20 (la cuota oficial no está clara, así que el coste real puede ser mayor)."],
  ["Needs about $75 (application / program fee $50 + required prep costs $25), over your budget of $40; you are short $35.",
    "大约需要 $75（报名费或项目费 $50 + 必需准备费用 $25），超出你的预算 $40；你还差 $35。",
    "Necesita aproximadamente $75 (cuota de solicitud o del programa: $50 + preparación obligatoria: $25), más que tu presupuesto de $40; la diferencia es de $35."],
  ["Needs about $50 (application / program fee $50), over your budget of $40; you are short $10.",
    "大约需要 $50（报名费或项目费 $50），超出你的预算 $40；你还差 $10。",
    "Necesita aproximadamente $50 (cuota de solicitud o del programa: $50), más que tu presupuesto de $40; la diferencia es de $10."],
  ["Transportation barrier: this is in person / hybrid, and right now you have almost no way to get there on your own; the organizer says you must pay for your own travel, so good local transportation is not enough.",
    "交通障碍：这是线下或混合形式，而你目前几乎没有办法自己去到现场；主办方说明需要自费差旅，所以只有本地交通方便还不够。",
    "Obstáculo de transporte: es presencial o híbrido, y ahora mismo casi no tienes forma de llegar por tu cuenta; el organizador indica que debes pagar tu propio viaje, así que no basta con tener buen transporte local."],
  ["Transportation barrier: the organizer says you must pay for your own travel.", "交通障碍：主办方说明需要自费差旅。", "Obstáculo de transporte: el organizador indica que debes pagar tu propio viaje."],
  ["The program needs about 3 hours per week; you have 1 hour per week, so you are short 2 hours per week.",
    "这个项目每周大约需要 3 小时；你每周有 1 小时，所以每周还差 2 小时。",
    "El programa requiere aproximadamente 3 horas a la semana; tú tienes 1 hora a la semana, así que la diferencia es de 2 horas a la semana."],
  ["The deadline (2026-11-01) has passed, so you can't apply this round. Watch for the next round or similar opportunities in the same field.",
    "截止日期（2026-11-01）已过，本轮无法申请。请留意下一轮，或同一领域的类似机会。",
    "La fecha límite (2026-11-01) ya pasó, así que no puedes solicitar en esta convocatoria. Estate atento a la próxima convocatoria o a oportunidades parecidas del mismo campo."],
  ["The deadline is today (2026-12-09). About 1 hour of required prep is not done, and that can't be finished today.",
    "今天就是截止日期（2026-12-09）。还有大约 1 小时的必需准备没有完成，今天做不完。",
    "La fecha límite es hoy (2026-12-09). Queda aproximadamente 1 hora de preparación obligatoria sin hacer, y no se puede terminar hoy."],
  ["The deadline is today (2026-12-09). About 3 hours of required prep are not done, and that can't be finished today.",
    "今天就是截止日期（2026-12-09）。还有大约 3 小时的必需准备没有完成，今天做不完。",
    "La fecha límite es hoy (2026-12-09). Quedan aproximadamente 3 horas de preparación obligatoria sin hacer, y no se pueden terminar hoy."],
  ["Before the deadline (1 day left) you need about 3 hours of required prep. At 1 hour per week that is not enough; you are short about 20 hours per week (rounded up to 0.5 hours).",
    "距离截止还有 1 天，你需要大约 3 小时的必需准备。按每周 1 小时计算不够；每周大约还差 20 小时（向上取整到 0.5 小时）。",
    "Antes de la fecha límite (en 1 día) necesitas aproximadamente 3 horas de preparación obligatoria. Con 1 hora a la semana no es suficiente; la diferencia es de aproximadamente 20 horas a la semana (redondeado hacia arriba a 0.5 horas)."],

  // lib/match/explain.ts reasons
  ["Matches your interests: computer_science, climate.", "符合你的兴趣：计算机科学、气候。", "Coincide con tus intereses: informática, clima."],
  ["None of your interests match this opportunity's fields (astronomy, citizen_science).",
    "你的兴趣与这个机会的领域（天文学、公民科学）都不重合。",
    "Ninguno de tus intereses coincide con las áreas de esta oportunidad (astronomía, ciencia ciudadana)."],
  ["You meet every hard official requirement we can check.", "在我们能核对的官方硬性要求上，你全部符合。", "Cumples todos los requisitos oficiales obligatorios que podemos comprobar."],
  ['You don\'t meet this hard official requirement: "Texas resident" (not something you can change by preparing).',
    "你不满足这项官方硬性要求：“Texas resident”（不是靠准备能改变的）。",
    'No cumples este requisito oficial obligatorio: "Texas resident" (no es algo que puedas cambiar preparándote).'],
  ['You don\'t meet 5 hard official requirements: "A" (you may meet it later as you get older); "B" (something you can work on yourself); "C" (not something you can change by preparing), and 2 more. If you meet it later, check the official requirements again at that time, since they can change.',
    "你有 5 项官方硬性要求不满足：“A”（年龄增长后可能会满足）；“B”（可以靠自己努力达成）；“C”（不是靠准备能改变的），另有 2 项。如果你以后满足了，请到时再查看一次官方要求，因为要求可能会变。",
    'No cumples 5 requisitos oficiales obligatorios: "A" (podrías cumplirlo más adelante al cumplir años); "B" (algo en lo que puedes trabajar por tu cuenta); "C" (no es algo que puedas cambiar preparándote), y 2 más. Si más adelante lo cumples, vuelve a revisar entonces los requisitos oficiales, porque pueden cambiar.'],
  ['We can\'t check this hard requirement yet: "Grade 9-12" (fill in your grade in your Skill Passport). We did not guess.',
    "这项硬性要求我们还无法核对：“Grade 9-12”（在技能护照里填写你的年级）。我们没有猜测。",
    'Todavía no podemos comprobar este requisito obligatorio: "Grade 9-12" (completa tu grado en tu Pasaporte de habilidades). No hemos hecho suposiciones.'],
  ['We can\'t check 2 hard requirements yet: "A" (confirm with the organizer); "B" (fill in your status in your Skill Passport). We did not guess.',
    "有 2 项硬性要求我们还无法核对：“A”（向主办方确认）；“B”（在技能护照里填写你的身份）。我们没有猜测。",
    'Todavía no podemos comprobar 2 requisitos obligatorios: "A" (confírmalo con el organizador); "B" (completa tu situación en tu Pasaporte de habilidades). No hemos hecho suposiciones.'],
  ["It runs online, so you can take part without traveling.", "它在线上进行，你不用出行就能参加。", "Se realiza en línea, así que puedes participar sin desplazarte."],
  ["The organizer has not said whether this is online or in person. Confirm the format with the organizer.",
    "主办方没有说明是线上还是线下。请向主办方确认形式。",
    "El organizador no ha indicado si es en línea o presencial. Confirma el formato con el organizador."],
  ["It is hybrid (partly in person), but the organizer has not said where (only the country is given), so we can't tell whether you can get there. Confirm the location with the organizer.",
    "这是混合形式（部分线下），但主办方没有说明具体地点（只给了国家），所以无法判断你能不能到达。请向主办方确认地点。",
    "Es híbrido (en parte presencial), pero el organizador no ha dicho dónde (solo indica el país), así que no podemos saber si puedes llegar. Confirma el lugar con el organizador."],
  ["It is in person, but the organizer has not said where, so we can't tell whether you can get there. Confirm the location with the organizer. Getting there still has an unresolved issue (such as paying for your own travel); see the transportation reason.",
    "这是线下活动，但主办方没有说明具体地点，所以无法判断你能不能到达。请向主办方确认地点。去现场仍有未解决的问题（例如需要自费差旅）；请看交通那一条。",
    "Es presencial, pero el organizador no ha dicho dónde, así que no podemos saber si puedes llegar. Confirma el lugar con el organizador. Llegar allí todavía tiene un problema sin resolver (por ejemplo, pagar tu propio viaje); consulta el apartado de transporte."],
  ["It is in person, but the organizer has not said where. Your profile says your transportation is limited; the organizer approved transportation support, but without the location we can't confirm it is enough. Confirm the location with the organizer.",
    "这是线下活动，但主办方没有说明具体地点。你的档案显示你的交通条件有限；主办方已批准交通支持，但不知道地点，就无法确认支持是否足够。请向主办方确认地点。",
    "Es presencial, pero el organizador no ha dicho dónde. Tu perfil indica que tu transporte es limitado; el organizador aprobó apoyo de transporte, pero sin saber el lugar no podemos confirmar que sea suficiente. Confirma el lugar con el organizador."],
  ["It is in person in Austin, Texas, US. We can't tell from your profile whether that is in your state; use the two-letter state code in your Skill Passport, or check with the organizer how travel works.",
    "这是线下活动，地点在 Austin, Texas, US。从你的档案无法判断那里是否在你所在的州；请在技能护照里使用两个字母的州代码，或向主办方询问出行怎么安排。",
    "Es presencial, en Austin, Texas, US. Con tu perfil no podemos saber si está en tu estado; usa el código de estado de dos letras en tu Pasaporte de habilidades, o consulta con el organizador cómo funciona el viaje."],
  ["It is in person in Cambridge, MA, US, which is outside your state. Reliable local transportation does not show that you can get there, and getting there has an unresolved issue (such as paying for your own travel); see the transportation reason.",
    "这是线下活动，地点在 Cambridge, MA, US，在你所在的州以外。本地交通方便并不代表你能到达那里，而且去那里还有未解决的问题（例如需要自费差旅）；请看交通那一条。",
    "Es presencial, en Cambridge, MA, US, fuera de tu estado. Tener buen transporte local no demuestra que puedas llegar, y llegar allí tiene un problema sin resolver (por ejemplo, pagar tu propio viaje); consulta el apartado de transporte."],
  ["It is hybrid (partly in person in Toronto, CA), which is outside your country; the transportation support the organizer approved covers getting there.",
    "这是混合形式（部分线下，地点在 Toronto, CA），在你所在的国家以外；主办方已批准的交通支持可以解决出行问题。",
    "Es híbrido (en parte presencial, en Toronto, CA), fuera de tu país; el apoyo de transporte que aprobó el organizador cubre cómo llegar."],
  ["It is in person in Newark, NJ, US, which is outside your state; the organizer says participants do not pay for their own travel. Confirm how travel is arranged.",
    "这是线下活动，地点在 Newark, NJ, US，在你所在的州以外；主办方说明参加者不需要自费差旅。请确认出行怎么安排。",
    "Es presencial, en Newark, NJ, US, fuera de tu estado; el organizador indica que los participantes no pagan su propio viaje. Confirma cómo se organiza el viaje."],
  ["It is hybrid (partly in person in TX, US), which is outside your state. Reliable local transportation does not show that you can get there. Check with the organizer how travel works and who pays for it.",
    "这是混合形式（部分线下，地点在 TX, US），在你所在的州以外。本地交通方便并不代表你能到达那里。请向主办方确认出行怎么安排、费用由谁承担。",
    "Es híbrido (en parte presencial, en TX, US), fuera de tu estado. Tener buen transporte local no demuestra que puedas llegar. Consulta con el organizador cómo funciona el viaje y quién lo paga."],
  ["It is in person in Pasadena, CA, US, and your profile says you can reliably get to places nearby. Check how far it is from you.",
    "这是线下活动，地点在 Pasadena, CA, US，你的档案显示你能稳定地到达附近的地方。请确认它离你有多远。",
    "Es presencial, en Pasadena, CA, US, y tu perfil indica que puedes llegar sin problema a lugares cercanos. Comprueba a qué distancia está de ti."],
  ["It is in person in Pasadena, CA, US. Your profile says your transportation is limited, but the transportation support the organizer approved covers getting there.",
    "这是线下活动，地点在 Pasadena, CA, US。你的档案显示你的交通条件有限，但主办方已批准的交通支持可以解决出行问题。",
    "Es presencial, en Pasadena, CA, US. Tu perfil indica que tu transporte es limitado, pero el apoyo de transporte que aprobó el organizador cubre cómo llegar."],
  ["It is hybrid (partly in person in TX, US), and your profile says you have almost no way to get to in-person places on your own.",
    "这是混合形式（部分线下，地点在 TX, US），而你的档案显示你几乎没有办法自己去线下场所。",
    "Es híbrido (en parte presencial, en TX, US), y tu perfil indica que casi no tienes forma de ir por tu cuenta a lugares presenciales."],
  ["It is in person. Your profile doesn't say what transportation you have, so we can't tell whether getting there works for you. Fill it in in your Skill Passport.",
    "这是线下活动。你的档案没有写交通情况，所以无法判断你能不能到达。请在技能护照里填写。",
    "Es presencial. Tu perfil no indica qué transporte tienes, así que no podemos saber si puedes llegar. Complétalo en tu Pasaporte de habilidades."],
  ["The program needs about 3 hours per week and you have 1 hour per week. 1 day is left before the deadline (2026-12-10); your required prep (about 1 hour) fits in that time at your weekly hours.",
    "这个项目每周大约需要 3 小时，你每周有 1 小时。距离截止日期（2026-12-10）还有 1 天；按你每周的可用时间，你的必需准备（大约 1 小时）来得及完成。",
    "El programa requiere aproximadamente 3 horas a la semana y tú tienes 1 hora a la semana. Queda 1 día para la fecha límite (2026-12-10); con tus horas semanales, tu preparación obligatoria (aproximadamente 1 hora) cabe en ese tiempo."],
  ["The time support the organizer approved covers the extra hours per week you would need. 57 days are left before the deadline (2027-01-15); your required prep (about 2.5 hours) fits with that support.",
    "主办方已批准的时间支持可以补上你每周还差的时间。距离截止日期（2027-01-15）还有 57 天；有了这项支持，你的必需准备（大约 2.5 小时）来得及完成。",
    "El apoyo de tiempo que aprobó el organizador cubre las horas semanales extra que necesitarías. Quedan 57 días para la fecha límite (2027-01-15); con ese apoyo, tu preparación obligatoria (aproximadamente 2.5 horas) cabe en ese tiempo."],
  ["The deadline (2026-12-09) is today; your required prep is about 2 hours. We can't fully check the time yet: the exact closing time and time zone on the deadline day and how many hours you have each week are missing or unclear. To check it, fill in how many hours you have each week in your Skill Passport.",
    "今天就是截止日期（2026-12-09）；你的必需准备大约需要 2 小时。我们还无法完整核对时间：截止当天的具体截止时间和时区和你每周有多少小时还缺失或不清楚。要核对这一点，请在技能护照里填写你每周有多少小时。",
    "La fecha límite (2026-12-09) es hoy; tu preparación obligatoria es de aproximadamente 2 horas. Todavía no podemos comprobar del todo el tiempo: falta o no está claro: la hora exacta de cierre y la zona horaria del día límite y cuántas horas tienes cada semana. Para comprobarlo, indica en tu Pasaporte de habilidades cuántas horas tienes cada semana."],
  ["No deadline is listed (it may be rolling); check the official page. We can't fully check the time yet: today's date and how many hours per week the program needs are missing or unclear. To check it, confirm how many hours per week the program needs with the organizer and reload the page so it can pass today's date.",
    "没有列出截止日期（可能是滚动招募）；请查看官方页面。我们还无法完整核对时间：今天的日期和这个项目每周需要多少小时还缺失或不清楚。要核对这一点，请向主办方确认这个项目每周需要多少小时，并重新加载页面，让它能读取今天的日期。",
    "No se indica fecha límite (puede ser de admisión continua); consulta la página oficial. Todavía no podemos comprobar del todo el tiempo: falta o no está claro: la fecha de hoy y cuántas horas a la semana requiere el programa. Para comprobarlo, confirma con el organizador cuántas horas a la semana requiere el programa y vuelve a cargar la página para que pueda usar la fecha de hoy."],
  ["Needs about $50 (application / program fee $50), over your budget of $40; you are short $10. Approved support already covers $5 of it, so about $5 is still uncovered. The organizer says financial aid is available, but that does not mean you have it. There are 2 pending support requests for this; they are not in effect yet (pending is not approved).",
    "大约需要 $50（报名费或项目费 $50），超出你的预算 $40；你还差 $10。已批准的支持已经抵掉其中的 $5，所以大约还有 $5 没有着落。主办方说有经济资助，但这不代表你已经获得资助。这一项有 2 个待处理的支持申请；它们还没有生效（待处理不等于已批准）。",
    "Necesita aproximadamente $50 (cuota de solicitud o del programa: $50), más que tu presupuesto de $40; la diferencia es de $10. El apoyo aprobado ya cubre $5 de eso, así que quedan aproximadamente $5 sin cubrir. El organizador indica que hay ayuda económica, pero eso no significa que la tengas. Hay 2 solicitudes de apoyo pendientes para esto; todavía no tienen efecto (pendiente no significa aprobada)."],
  ["The fee waiver the organizer approved covers the $10 you were short.", "主办方已批准的费用减免可以补上你差的 $10。", "La exención de la cuota que aprobó el organizador cubre la cantidad que te faltaba ($10)."],
  ["It costs about $75 (fee $50 + required prep $25), within your budget of $100.",
    "大约需要 $75（报名费 $50 + 必需准备 $25），在你的预算 $100 以内。",
    "Cuesta aproximadamente $75 (cuota $50 + preparación obligatoria $25), dentro de tu presupuesto de $100."],
  ["The official fee is not clear. Required prep alone (about $10) fits your budget of $30, but the total may be more. We can't tell yet whether it fits what you can pay. To check it, confirm the official fee with the organizer.",
    "官方费用不清楚。仅必需的准备（大约 $10）在你的预算 $30 以内，但总费用可能更高。目前还无法判断它是否在你能承担的范围内。要核对这一点，请向主办方确认官方费用。",
    "La cuota oficial no está clara. Solo la preparación obligatoria (aproximadamente $10) cabe en tu presupuesto de $30, pero el total puede ser mayor. Todavía no podemos saber si se ajusta a lo que puedes pagar. Para comprobarlo, confirma con el organizador la cuota oficial."],
  ["The official fee is not clear. Required prep alone (about $40) is more than your budget of $30; it only fits once the $10 of support the organizer approved is added, and the official fee may make the total higher. We can't tell yet whether it fits what you can pay. To check it, confirm the official fee with the organizer.",
    "官方费用不清楚。仅必需的准备（大约 $40）就超过你的预算 $30；加上主办方已批准的 $10 支持后才够，而且官方费用可能让总额更高。目前还无法判断它是否在你能承担的范围内。要核对这一点，请向主办方确认官方费用。",
    "La cuota oficial no está clara. Solo la preparación obligatoria (aproximadamente $40) supera tu presupuesto de $30; solo cabe al sumar los $10 de apoyo que aprobó el organizador, y la cuota oficial puede hacer que el total sea mayor. Todavía no podemos saber si se ajusta a lo que puedes pagar. Para comprobarlo, confirma con el organizador la cuota oficial."],
  ["There is no fee, and the required prep has no listed cost.", "没有报名费，必需的准备也没有列出费用。", "No hay cuota, y la preparación obligatoria no tiene coste indicado."],
  ["It doesn't list any required devices.", "它没有列出必需的设备。", "No indica ningún dispositivo obligatorio."],
  ["It needs a laptop and reliable home internet. Your profile doesn't say which devices you have, so we can't tell. Fill it in in your Skill Passport.",
    "它需要笔记本电脑和稳定的家庭网络。你的档案没有写你有哪些设备，所以无法判断。请在技能护照里填写。",
    "Necesita un portátil e internet fiable en casa. Tu perfil no indica qué dispositivos tienes, así que no podemos saberlo. Complétalo en tu Pasaporte de habilidades."],
  ["You have the required device (a webcam).", "你有必需的设备（网络摄像头）。", "Tienes el dispositivo obligatorio (una cámara web)."],
  ["You have the required devices (a laptop, a webcam and a smartphone).", "你有必需的设备（笔记本电脑、网络摄像头和智能手机）。", "Tienes los dispositivos obligatorios (un portátil, una cámara web y un teléfono inteligente)."],
  ["The laptop loan the organizer approved covers the laptop requirement. Needs a webcam, which is not in your profile. There is a pending support request for this; it is not in effect yet (pending is not approved).",
    "主办方已批准的笔记本电脑借用可以满足笔记本电脑这项要求。需要网络摄像头，但你的档案里没有。这一项有 1 个待处理的支持申请；它还没有生效（待处理不等于已批准）。",
    "El préstamo de portátil que aprobó el organizador cubre el requisito de portátil. Necesita una cámara web, que no está en tu perfil. Hay una solicitud de apoyo pendiente para esto; todavía no tiene efecto (pendiente no significa aprobada)."],
  ["The home internet support the organizer approved covers the home internet requirement.",
    "主办方已批准的家庭网络支持可以满足家庭网络这项要求。",
    "El apoyo de internet en casa que aprobó el organizador cubre el requisito de internet en casa."],
  ["The organizer approved a travel subsidy, but where exactly it takes place is not clear, so we can't confirm it is enough. To check it, confirm where exactly it takes place with the organizer.",
    "主办方批准了交通补贴，但具体在哪里举办还不清楚，所以无法确认它是否足够。要核对这一点，请向主办方确认具体在哪里举办。",
    "El organizador aprobó un subsidio de viaje, pero no tenemos claro dónde se realiza exactamente, así que no podemos confirmar que sea suficiente. Para comprobarlo, confirma con el organizador dónde se realiza exactamente."],
  ["The travel subsidy and alternative way to take part the organizer approved covers getting there.",
    "主办方已批准的交通补贴和其他参与方式可以解决出行问题。",
    "Lo que aprobó el organizador (subsidio de viaje y forma alternativa de participar) cubre cómo llegar."],
  ["We can't fully check transportation yet: your transportation is missing or unclear. To check it, fill in your transportation in your Skill Passport.",
    "我们还无法完整核对交通：你的交通情况还缺失或不清楚。要核对这一点，请在技能护照里填写你的交通情况。",
    "Todavía no podemos comprobar del todo el transporte: falta o no está claro: tu transporte. Para comprobarlo, indica en tu Pasaporte de habilidades tu transporte."],
  ["No transportation barrier: your transportation is reliable and the organizer does not require you to pay for your own travel.",
    "没有交通障碍：你的交通方便可靠，而且主办方不要求自费差旅。",
    "No hay obstáculo de transporte: tu transporte es fiable, y el organizador no te pide pagar tu propio viaje."],

  // lib/match/explain.ts summaries
  ["You can't apply this round because you don't meet a hard requirement.", "你本轮无法申请，因为你不满足一项硬性要求。", "No puedes solicitar en esta convocatoria porque no cumples un requisito obligatorio."],
  ['You can\'t apply this round because you don\'t meet the hard requirement "High school senior" (and 1 more hard requirement).',
    "你本轮无法申请，因为你不满足硬性要求“High school senior”（另有 1 项硬性要求）。",
    'No puedes solicitar en esta convocatoria porque no cumples el requisito obligatorio "High school senior" (y 1 requisito obligatorio más).'],
  ['You can\'t apply this round because you don\'t meet the hard requirement "High school senior" (and 2 more hard requirements).',
    "你本轮无法申请，因为你不满足硬性要求“High school senior”（另有 2 项硬性要求）。",
    'No puedes solicitar en esta convocatoria porque no cumples el requisito obligatorio "High school senior" (y 2 requisitos obligatorios más).'],
  ['Right now you don\'t meet the hard requirement "Python basics" — this is something you can work on yourself.',
    "你目前不满足硬性要求“Python basics”——这是你可以靠自己努力达成的。",
    'Ahora mismo no cumples el requisito obligatorio "Python basics"; es algo en lo que puedes trabajar por tu cuenta.'],
  ['First confirm with the organizer (or fill in your profile) whether you qualify: "A", "B", "C" and 2 more; even then, it is not realistic right now because of unresolved time and transportation barriers; it matches your interests (stem).',
    "先向主办方确认（或补全档案）你是否符合：“A”、“B”、“C”，另有 2 项；即使符合，目前也不现实，因为还有未解决的时间和交通障碍；它符合你的兴趣（STEM）。",
    'Primero confirma con el organizador (o completa tu perfil) si cumples: "A", "B", "C" y 2 más; aun así, ahora mismo no es realista porque hay obstáculos de tiempo y transporte sin resolver; coincide con tus intereses (STEM).'],
  ['First confirm with the organizer (or fill in your profile) whether you qualify: "A"; it doesn\'t overlap with your listed interests.',
    "先向主办方确认（或补全档案）你是否符合：“A”；它与你填写的兴趣没有重合。",
    'Primero confirma con el organizador (o completa tu perfil) si cumples: "A"; no coincide con los intereses que indicaste.'],
  ["You meet the hard requirements we can check and, based on current info, it is within reach (this is not a prediction of admission); it matches your interests (computer_science).",
    "你符合我们能核对的硬性要求，而且根据目前的信息，它在你能做到的范围内（这不是对录取的预测）；它符合你的兴趣（计算机科学）。",
    "Cumples los requisitos obligatorios que podemos comprobar y, según la información actual, está a tu alcance (esto no predice la admisión); coincide con tus intereses (informática)."],
  ["You meet the hard requirements we can check, but it is not realistic right now because the deadline for this round has passed; we can't compare it with your interests yet.",
    "你符合我们能核对的硬性要求，但目前不现实，因为本轮截止日期已过；我们还无法把它和你的兴趣比较。",
    "Cumples los requisitos obligatorios que podemos comprobar, pero ahora mismo no es realista porque la fecha límite de esta convocatoria ya pasó; todavía no podemos compararla con tus intereses."],
  ["You meet the hard requirements we can check, but we can't tell yet whether it is realistic: we still need the official fee and how many hours per week the program needs; it doesn't overlap with your listed interests.",
    "你符合我们能核对的硬性要求，但还无法判断是否现实：我们还需要知道官方费用和这个项目每周需要多少小时；它与你填写的兴趣没有重合。",
    "Cumples los requisitos obligatorios que podemos comprobar, pero todavía no podemos saber si es realista: aún necesitamos saber la cuota oficial y cuántas horas a la semana requiere el programa; no coincide con los intereses que indicaste."],
];

describe("eligibility, reachability and match sentences in zh and es (messages/engine-match.ts)", () => {
  it.each(CASES)("%s", (english, chinese, spanish) => {
    expect(translateEngineText("zh", english)).toBe(chinese);
    expect(translateEngineText("es", english)).toBe(spanish);
    expect(translateEngineText("en", english)).toBe(readableEngineText(english));
  });

  it("captured official text and labels stay literal, even when they look like templates or markup", () => {
    const tricky = 'Bring {x} & <script>alert("1")</script> "quoted" — 100% {quote}';
    for (const locale of ["zh", "es"] as const) {
      const confirm = translateEngineText(locale, `Confirm with the organizer (or check it yourself), using the official text: "${tricky}".`);
      expect(confirm).toContain(tricky);
      expect(confirm).not.toBe(`Confirm with the organizer (or check it yourself), using the official text: "${tricky}".`);
      const fill = translateEngineText(locale, `Add your age to your profile first. Still unsure? Confirm with the organizer using the official text: "${tricky}".`);
      expect(fill).toContain(tricky);
      const label = 'Grade {grade} <b>only</b>';
      expect(translateEngineText(locale, `Not reachable right now: you don't meet the hard requirement "${label}".`)).toContain(label);
      expect(translateEngineText(locale, `You can't apply this round because you don't meet the hard requirement "${label}" (and 1 more hard requirement).`)).toContain(label);
      expect(translateEngineText(locale, `It is in person in {city} <i>, and your profile says your transportation is limited.`)).toContain("{city} <i>");
    }
    expect(translateEngineText("zh", `Confirm with the organizer, using the official text: "${tricky}".`)).toBe(`请根据官方原文向主办方确认：“${tricky}”。`);
  });

  it("leaves unknown or changed wording exactly as written", () => {
    const unknown = [
      "Not reachable right now: something new happened.",
      "We can't tell yet if this is reachable. missing info: your favourite colour.",
      "Needs a jetpack, which is not in your profile.",
      "Matches your interests: stem. Extra sentence we do not know.",
      'You don\'t meet this hard official requirement: "A" (because we said so).',
      'We can\'t check this hard requirement yet: "A" (ask a friend). We did not guess.',
      "Transportation barrier: the bus is late.",
      "It is in person in Ohio, and your profile says you own a bicycle.",
      "To check it, ask around.",
      'First confirm with the organizer (or fill in your profile) whether you qualify: "A"; it is sunny today.',
      "The program needs about 3 hours per week; you have lots of time.",
      'Confirm with the organizer (or check it yourself), using the official text: "A". And then some.',
    ];
    for (const text of unknown) for (const locale of ["zh", "es"] as const) expect(translateEngineText(locale, text)).toBe(text);
  });

  it("Spanish numbers agree (1 hora, 2 horas, 1 día, 2 días); Chinese has no plural", () => {
    expect(translateEngineText("es", "The program needs about 1 hour per week; you have 0.5 hours per week, so you are short 0.5 hours per week."))
      .toBe("El programa requiere aproximadamente 1 hora a la semana; tú tienes 0.5 horas a la semana, así que la diferencia es de 0.5 horas a la semana.");
    expect(translateEngineText("es", "The program needs about 2 hours per week and you have 1 hour per week."))
      .toBe("El programa requiere aproximadamente 2 horas a la semana y tú tienes 1 hora a la semana.");
    expect(translateEngineText("es", "2 days are left before the deadline (2026-12-11); no required prep is left."))
      .toBe("Quedan 2 días para la fecha límite (2026-12-11); no te queda preparación obligatoria.");
    expect(translateEngineText("zh", "1 day is left before the deadline (2026-12-10); no required prep is left."))
      .toBe("距离截止日期（2026-12-10）还有 1 天；没有剩下的必需准备。");
  });

  it("every new key has the same placeholders in en, zh and es, and zh is not an English copy", () => {
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const keys = Object.keys(en).filter((key) => /^map\.engine\.(unit|list|elig|reach|info|barrier|device|deviceNoun|transport|pending|interest|fmt|what|own|time|check|cost|dev|tr|sum)\./.test(key)) as (keyof typeof en)[];
    expect(keys.length).toBeGreaterThan(150);
    for (const key of keys) {
      expect(placeholders(zh[key]), key).toEqual(placeholders(en[key]));
      expect(placeholders(es[key]), key).toEqual(placeholders(en[key]));
      expect(zh[key], key).not.toBe(en[key]);
    }
  });
});
