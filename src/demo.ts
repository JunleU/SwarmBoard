import type { Agent, Activity, Session } from './model.ts'

// Demo events use a relative clock. They never enter the local or imported snapshots.
type Row = [number, number, Activity['kind'], string, string]
const history: Row[] = [
  [0, 0, 'start', '开始任务', '实现用户登录与注册功能'],
  [0, 146, 'spawn', '派生子智能体', 'Explorer'],
  [2, 194, 'read', '读取文件', 'package.json'],
  [0, 450, 'spawn', '派生子智能体', 'Backend'],
  [3, 514, 'file', '修改文件', 'src/lib/session.ts'],
  [0, 538, 'spawn', '派生子智能体', 'Frontend'],
  [1, 683, 'read', '读取文件', 'src/styles/theme.css'],
  [3, 725, 'spawn', '派生子智能体', 'Reviewer'],
  [2, 767, 'done', '完成任务', '已梳理项目结构与依赖'],
  [1, 812, 'command', '执行命令', 'npm run typecheck'],
  [5, 917, 'read', '读取文件', 'src/api/auth.ts'],
  [3, 946, 'file', '修改文件', 'src/middleware/auth.ts'],
  [5, 986, 'done', '完成任务', '接口安全审查通过'],
  [1, 1007, 'spawn', '派生子智能体', 'Tester'],
  [4, 1028, 'wait', '等待依赖', '等待前端登录模块完成'],
  [0, 1048, 'message', '更新计划', '整合登录与注册流程'],
  [3, 1061, 'read', '读取文件', 'src/models/user.ts'],
  [1, 1082, 'file', '修改文件', 'src/components/LoginForm.tsx'],
  [3, 1099, 'command', '执行命令', 'npm run test:api'],
  [0, 1110, 'message', '发送消息', '同步接口定义至 Frontend'],
  [1, 1120, 'file', '修改文件', 'src/pages/Login.tsx'],
]
const incoming: Row[] = [
  [3, 0, 'file', '修改文件', 'src/api/auth.ts'],
  [1, 0, 'command', '执行命令', 'npm run lint'],
  [0, 0, 'read', '读取文件', 'src/routes/index.ts'],
  [1, 0, 'file', '修改文件', 'src/hooks/useAuth.ts'],
  [3, 0, 'command', '执行命令', 'npm run test:api'],
  [0, 0, 'message', '发送消息', '检查表单校验与接口错误处理'],
  [3, 0, 'read', '读取文件', 'src/lib/session.ts'],
  [1, 0, 'file', '修改文件', 'src/pages/Register.tsx'],
  [0, 0, 'command', '执行命令', 'git diff --stat'],
  [3, 0, 'file', '修改文件', 'src/models/user.ts'],
  [1, 0, 'read', '读取文件', 'src/components/LoginForm.tsx'],
  [0, 0, 'message', '更新计划', '汇总子任务进度'],
]

function demoSession(id: string, project: string, start: number, tick: number, archived = false): Session {
  const agents: Agent[] = []
  const add = (
    name: string,
    task: string,
    parent: number,
    state: Agent['state'],
    tokens: number,
    tools: number,
    begin: number,
    end: number,
  ) => {
    const started = start + begin * 1000
    const updated = start + end * 1000
    const input = Math.round(tokens * 0.76)
    const samples = Array.from({ length: 24 }, (_, i) => {
      const proportion = (i + 1) / 24
      return {
        time: started + (updated - started) * proportion,
        tokens: Math.round(tokens * proportion),
        calls: Math.round(tools * proportion),
      }
    })
    agents.push({
      id: id + '-' + agents.length,
      parent: agents[parent]?.id,
      name,
      task,
      role: parent === -1 ? '主智能体' : '子智能体',
      state,
      project,
      model: 'gpt-5.4',
      started,
      updated,
      usage: { total: tokens, input, output: tokens - input },
      tools,
      samples,
      events: [],
    })
  }
  add('Codex', '任务编排与调度', -1, 'running', 32400, 14, 0, 1110)
  add('Frontend', '构建登录与注册页面', 0, 'running', 28600, 22, 538, 1120)
  add('Explorer', '分析项目结构与依赖', 0, 'done', 18200, 12, 146, 767)
  add('Backend', '实现身份认证 API', 0, 'running', 24800, 21, 450, 1099)
  add('Tester', '编写端到端测试', 1, 'waiting', 8200, 6, 1007, 1028)
  add('Reviewer', '审查接口安全性', 3, 'done', 16400, 11, 725, 986)

  const append = ([index, seconds, kind, label, detail]: Row) => {
    const a = agents[index]
    const time = start + seconds * 1000
    a.events.push({ time, kind, label, detail })
    a.updated = Math.max(a.updated, time)
  }
  history.forEach(append)
  if (archived) {
    agents[0].task = '实现用户登录与注册功能'
    agents.forEach((agent, index) => {
      if (agent.state === 'done') return
      agent.state = 'done'
      append([index, 1265 - index * 23, 'done', '完成任务', agent.task])
    })
  } else {
    for (let i = Math.max(0, tick - 120); i < tick; i++) {
      const [index, , kind, label, detail] = incoming[i % incoming.length]
      append([index, 1122 + (i + 1) * 10, kind, label, detail])
    }
    incoming.forEach(([index, , kind], i) => {
      const count = Math.floor((tick + incoming.length - 1 - i) / incoming.length)
      const agent = agents[index]
      agent.usage.input += 203 * count
      agent.usage.output += 82 * count
      agent.usage.total += 285 * count
      if (kind !== 'message') agent.tools += count
    })
  }
  return { id: agents[0].id, agents, updated: Math.max(...agents.map((a) => a.updated)) }
}

export function demoSessions(base: number, tick: number) {
  return [
    demoSession('demo-live', 'orbit-web', base - 1122_000, tick),
    demoSession('demo-history', 'atlas-console', base - 86_400_000, 0, true),
  ]
}
