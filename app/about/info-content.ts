export type InfoCopy = {
    title: string;
    intro: string;
    sections: { title: string; paragraphs: string[]; href?: string; link?: string; id?: string }[];
};

export const aboutCopy: Record<"en" | "zh" | "es", InfoCopy> = {
    en: {
        title: "About Opportunity Compass",
        intro: "Find opportunities, understand what is known and unknown, and plan the preparation you can realistically take on.",
        sections: [
            { title: "From a listing to a next step", paragraphs: ["Quest Board brings opportunity information together. Skill Passport records the profile and evidence you choose to provide. The Map explores preparation routes, and Journal helps you track tasks, materials and application progress."], href: "/guide", link: "Read the getting-started guide" },
            { title: "Evidence before confidence", paragraphs: ["Official links and recorded verification dates help you check a listing. Missing information stays unknown. A program fee is different from travel or accommodation costs; a preparation estimate is different from weekly participation hours.", "Organizer-required application materials are distinguished from optional team suggestions. Official wording is evidence to review, not a guarantee that an application is currently open."] },
            { title: "Feasibility, with limits", paragraphs: ["Checks and route planning use the recorded rules, your inputs and resource constraints. Pending support is not treated as approved funding. Unknown details can prevent a confident conclusion.", "A route or requirements check does not guarantee eligibility, selection, funding or admission. Opportunity Compass does not rank students or replace the organizer's official decision."] },
            { title: "Real records and demonstrations", paragraphs: ["Sample profiles, opportunities and local publisher demonstrations are labelled. A sample route illustrates how the tool works; it does not establish that a real opportunity is available or that a real student achieved an outcome.", "We do not claim demonstrated improvements in admissions or participation. Check the official source before committing time, money or personal information."] },
            { title: "For students and their supporters", paragraphs: ["Students can explore independently. Schools, clubs and nonprofits can use a short guided walkthrough to help students identify information gaps and their next preparation step. The site is not an official partner or endorsement of the listed organizers."], href: "/guide#organizations", link: "Introduction for schools, clubs and nonprofits" },
        ],
    },
    zh: {
        title: "关于 Opportunity Compass",
        intro: "发现机会，分清已知与未知，再安排自己能够承担的准备行动。",
        sections: [
            { title: "从一条机会到下一步行动", paragraphs: ["Quest Board 汇集机会信息；Skill Passport 记录你选择提供的档案与经历证据；Map 探索准备路线；Journal 帮助跟踪任务、材料和申请进度。"], href: "/guide", link: "阅读入门指南" },
            { title: "先看依据，再下结论", paragraphs: ["官方链接和记录的核验日期方便你复查信息。缺失的信息保持未知。项目费用不等于交通住宿总费用，准备任务的估时也不等于每周参与项目的工时。", "页面区分主办方要求的申请材料与团队提供的可选建议。官方原文是供你复查的依据，不保证申请当前仍然开放。"] },
            { title: "可行性判断有边界", paragraphs: ["规则检查和路线规划基于已录入的要求、你的输入与资源限制。尚未获批的支持不会计作已获得的资助；信息不足时，系统可能无法给出明确结论。", "路线或要求检查不保证申请资格、入选、资助或录取。Opportunity Compass 不给学生排名，也不能替代主办方的正式决定。"] },
            { title: "真实记录与演示分开", paragraphs: ["示例档案、示例机会与本地发布演示均有标记。示例路线用于说明功能，不代表真实机会当前可参与，也不代表真实学生取得过相应结果。", "我们不宣称已经证实能够提高录取率或参与率。在投入时间、金钱或提交个人信息前，请先核对官网。"] },
            { title: "面向学生及支持他们的人", paragraphs: ["学生可以独立探索；学校、社团和公益组织也可以通过简短演示，帮助学生找出信息缺口及下一步准备行动。本站不代表所列主办方，也不表示与其存在官方合作或背书。"], href: "/guide#organizations", link: "学校、社团与公益组织介绍" },
        ],
    },
    es: {
        title: "Acerca de Opportunity Compass",
        intro: "Encuentra oportunidades, distingue lo que se sabe de lo que falta por confirmar y planifica pasos de preparación que puedas asumir.",
        sections: [
            { title: "De una oportunidad al siguiente paso", paragraphs: ["Quest Board reúne información sobre oportunidades. Skill Passport guarda el perfil y las pruebas que decides aportar. Map explora rutas de preparación, y Journal te ayuda a seguir tareas, materiales y el progreso de tus solicitudes."], href: "/guide", link: "Leer la guía para empezar" },
            { title: "Primero las fuentes, luego las conclusiones", paragraphs: ["Los enlaces oficiales y las fechas de verificación registradas te ayudan a revisar cada oportunidad. La información que falta se mantiene como desconocida. La cuota de un programa no equivale a los gastos de viaje o alojamiento; una estimación de preparación no equivale a las horas semanales de participación.", "Distinguimos los materiales exigidos por la organización de las sugerencias opcionales del equipo. El texto oficial sirve para comprobar la información; no garantiza que la convocatoria siga abierta."] },
            { title: "La viabilidad tiene límites", paragraphs: ["Las comprobaciones y rutas usan las reglas registradas, tus datos y tus recursos. Una ayuda pendiente no cuenta como financiación aprobada. Los datos desconocidos pueden impedir una conclusión segura.", "Una ruta o comprobación de requisitos no garantiza elegibilidad, selección, financiación ni admisión. Opportunity Compass no clasifica a los estudiantes ni sustituye la decisión oficial de la organización."] },
            { title: "Registros reales y demostraciones", paragraphs: ["Los perfiles, oportunidades y ejemplos locales de publicación están identificados como muestras. Una ruta de ejemplo muestra cómo funciona la herramienta; no demuestra que exista una oportunidad real disponible ni que una persona real haya logrado ese resultado.", "No afirmamos que se hayan demostrado mejoras en admisiones o participación. Consulta la fuente oficial antes de dedicar tiempo, dinero o datos personales."] },
            { title: "Para estudiantes y quienes les apoyan", paragraphs: ["Los estudiantes pueden explorar por su cuenta. Escuelas, clubes y organizaciones sin fines de lucro pueden usar una breve guía para ayudarles a detectar información que falta y elegir un siguiente paso. Este sitio no es socio oficial ni cuenta con el respaldo de las organizaciones mencionadas."], href: "/guide#organizations", link: "Introducción para escuelas, clubes y organizaciones sin fines de lucro" },
        ],
    },
};

export const guideCopy: Record<"en" | "zh" | "es", InfoCopy> = {
    en: {
        title: "Getting started",
        intro: "Start with one opportunity and one next step. You do not need to complete every page at once.",
        sections: [
            { title: "1. Explore and check the source", paragraphs: ["Search Quest Board by interest or type, then narrow the results by location, format, recorded fee or weekly hours. Unknown fees or hours are excluded when you apply those limits; they are not treated as zero.", "Open a detail page and follow the official link. Confirm the deadline, eligibility, participation format and costs. A verification date records a previous check. Past recorded deadlines move to the archive, with no assumed next-cycle date."], href: "/quests", link: "Open Quest Board" },
            { title: "2. Add only the profile information you want to use", paragraphs: ["In Skill Passport, enter relevant availability, resources, interests and evidence. A missing field may leave a check unknown. Sample profiles are fictional examples; their information does not become your personal history.", "Keep private documents and identifiers out of public notes and reports. Use Your data to inspect the available export and deletion controls."], href: "/passport", link: "Open Skill Passport" },
            { title: "3. Read the reasons before choosing a route", paragraphs: ["Review eligibility, practical barriers, missing information and alternatives on the detail page. Then explore growth routes in Map.", "A preparation route can help organize work within recorded limits. Estimates are not organizer commitments. Confirm travel arrangements and approved support yourself, and check the official requirements before applying."], href: "/map", link: "Explore Map" },
            { title: "4. Keep your next action in Journal", paragraphs: ["Add a relevant opportunity to Journal after creating or loading a profile. Track preparation, materials and application status there. Reusing a material is your choice; check that it fits each organizer's instructions.", "Archiving a past application cycle keeps your Journal history. Marking a task complete or recording an outcome is not external verification or an official submission."], href: "/journal", link: "Open Journal" },
            { title: "5. Know where your work is stored", paragraphs: ["Core exploration and planning can be used without an account. Browser-stored work can be lost if site data is cleared or you change browsers. Export important work using Your data and keep the file somewhere you control.", "Cloud accounts and synchronization depend on service configuration and the account/legal controls. The account page explains availability; creating a local profile does not create a cloud account."], href: "/data", link: "Open Your data" },
            { title: "For schools, clubs and nonprofits", id: "organizations", paragraphs: ["Suggested introduction: Opportunity Compass helps students explore opportunities, review official requirements and plan preparation around their available time and resources. It distinguishes missing information, team suggestions and sample demonstrations. It does not guarantee admission, funding or placement.", "For a short session, open a labelled sample profile, compare one opportunity's source with its detail page, and choose one preparation action. Invite students to verify the source themselves before moving to personal profiles. Do not collect or publish students' private records in a shared demonstration.", "This is a suggested walkthrough, not a report of measured educational impact, an institutional partnership or an organizer endorsement."] },
        ],
    },
    zh: {
        title: "使用指南",
        intro: "先选一条机会、确定一个下一步行动，不必一次填完所有页面。",
        sections: [
            { title: "1. 浏览机会，核对来源", paragraphs: ["在 Quest Board 按兴趣或类型查找，再按地点、参与形式、已知费用或每周工时筛选。使用费用或工时上限时，相应信息未知的机会会被排除，不会按零计算。", "打开详情并查看官方链接，确认截止时间、资格、参与形式和费用。核验日期只记录上一次检查的时间。已过记录截止日的申请周期进入归档，不会自动推算下一轮日期。"], href: "/quests", link: "打开 Quest Board" },
            { title: "2. 填写你希望用于判断的档案信息", paragraphs: ["在 Skill Passport 填入相关的可用时间、资源、兴趣与经历证据。缺少字段可能让检查结果保持未知。示例档案是虚构案例，其中的经历不会变成你的个人经历。", "不要把私人文件或身份信息写进公开笔记和报告。Your data 页面提供当前可用的导出和删除控制。"], href: "/passport", link: "打开 Skill Passport" },
            { title: "3. 先看原因，再选路线", paragraphs: ["在详情页查看资格、实际参与障碍、缺失信息和替代机会，再到 Map 探索成长路线。", "准备路线帮助你在已记录的限制下安排工作；估时不是主办方承诺。请自行确认差旅安排和已获批的支持，并在申请前复查官方要求。"], href: "/map", link: "打开 Map" },
            { title: "4. 在 Journal 跟踪下一步", paragraphs: ["创建或载入档案后，将合适的机会加入 Journal，跟踪准备任务、材料与申请状态。是否复用材料由你决定，每次都应检查材料是否符合相应主办方的说明。", "旧申请周期归档后，Journal 历史仍会保留。勾选任务完成或记录结果，不代表已获得外部核实，也不等于正式提交申请。"], href: "/journal", link: "打开 Journal" },
            { title: "5. 知道自己的数据存在哪里", paragraphs: ["核心浏览和规划功能无需账号即可使用。清除网站数据或更换浏览器可能丢失本地记录。请通过 Your data 导出重要内容，并把文件保存在自己掌握的位置。", "云端账号及同步取决于服务配置和账号、条款相关控制。请在账号页查看开放情况；创建本地档案不会自动创建云端账号。"], href: "/data", link: "打开 Your data" },
            { title: "学校、社团与公益组织介绍", id: "organizations", paragraphs: ["可用介绍文案：Opportunity Compass 帮助学生发现机会、复查官方要求，并结合可用时间与资源安排准备行动。它区分未知信息、团队建议和示例演示，不保证录取、资助或获得名额。", "短时演示可以从一份明确标记的示例档案开始，对照官网查看一条机会的详情，再确定一个准备行动。进入个人档案前，邀请学生自行核实来源；不要在共享演示中收集或公开学生的私人记录。", "上述内容是建议的使用流程，不代表已经测得的教育成效、机构合作或主办方背书。"] },
        ],
    },
    es: {
        title: "Guía para empezar",
        intro: "Empieza con una oportunidad y un siguiente paso. No tienes que completar todas las páginas de una vez.",
        sections: [
            { title: "1. Explora y comprueba la fuente", paragraphs: ["Busca en Quest Board por interés o tipo y filtra por ubicación, modalidad, cuota registrada u horas semanales. Cuando aplicas límites de cuota u horas, se excluyen las oportunidades cuyo dato es desconocido; no se les asigna un valor de cero.", "Abre la página de detalles y visita el enlace oficial. Confirma la fecha límite, los requisitos, la modalidad y los costes. La fecha de verificación registra una revisión anterior. Las convocatorias con plazos registrados ya vencidos pasan al archivo, sin suponer una fecha para el próximo ciclo."], href: "/quests", link: "Abrir Quest Board" },
            { title: "2. Añade solo los datos de perfil que quieras usar", paragraphs: ["En Skill Passport, indica la disponibilidad, los recursos, los intereses y las pruebas que consideres pertinentes. Si falta un dato, alguna comprobación puede quedar sin resolver. Los perfiles de muestra son ficticios; sus experiencias no se convierten en tu historial personal.", "No incluyas documentos privados ni identificadores en notas o informes públicos. En Tus datos puedes revisar las opciones disponibles de exportación y eliminación."], href: "/passport", link: "Abrir Skill Passport" },
            { title: "3. Lee los motivos antes de elegir una ruta", paragraphs: ["Revisa los requisitos, las barreras prácticas, la información que falta y las alternativas en la página de detalles. Después explora las rutas de desarrollo en Map.", "Una ruta de preparación puede ayudarte a organizar el trabajo dentro de los límites registrados. Las estimaciones no son compromisos de la organización. Confirma por tu cuenta los viajes y las ayudas aprobadas, y revisa los requisitos oficiales antes de solicitar."], href: "/map", link: "Explorar Map" },
            { title: "4. Sigue tu siguiente paso en Journal", paragraphs: ["Después de crear o cargar un perfil, añade una oportunidad pertinente a Journal. Allí puedes seguir la preparación, los materiales y el estado de la solicitud. Tú decides si reutilizas un material; comprueba que cumpla las instrucciones de cada organización.", "Archivar una convocatoria pasada conserva tu historial en Journal. Marcar una tarea como terminada o registrar un resultado no constituye una verificación externa ni una solicitud oficial."], href: "/journal", link: "Abrir Journal" },
            { title: "5. Conoce dónde se guardan tus datos", paragraphs: ["Puedes explorar y planificar sin una cuenta. Si borras los datos del sitio o cambias de navegador, podrías perder los registros guardados aquí. Exporta el trabajo importante desde Tus datos y guarda el archivo donde tú lo controles.", "Las cuentas en la nube y la sincronización dependen de la configuración del servicio y de las opciones de cuenta y acuerdos. La página de la cuenta explica su disponibilidad; crear un perfil local no crea una cuenta en la nube."], href: "/data", link: "Abrir Tus datos" },
            { title: "Para escuelas, clubes y organizaciones sin fines de lucro", id: "organizations", paragraphs: ["Presentación sugerida: Opportunity Compass ayuda a estudiantes a explorar oportunidades, revisar los requisitos oficiales y planificar la preparación según su tiempo y recursos. Distingue la información faltante, las sugerencias del equipo y las demostraciones de muestra. No garantiza admisión, financiación ni una plaza.", "Para una sesión breve, abre un perfil de muestra identificado, compara la fuente oficial de una oportunidad con su página de detalles y elige una acción de preparación. Invita a los estudiantes a verificar la fuente por sí mismos antes de pasar a perfiles personales. No recopiles ni publiques datos privados de estudiantes en una demostración compartida.", "Este es un recorrido sugerido, no un informe de impacto educativo medido, una alianza institucional ni un respaldo de las organizaciones."] },
        ],
    },
};
