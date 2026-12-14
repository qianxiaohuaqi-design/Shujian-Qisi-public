# 数见·启思

基于 DeepTutor 定制的数学教学应用，包含教学中心、交互课件、学习空间、个人模型配置及本地账号服务。

本目录用于私有源码同步。它包含 Python 后端、命令行入口、Next.js 前端、依赖清单和两组前端回归测试。后端的课件样例索引预设为空，仍可添加自己的课件。学情分析页保留空白模板下载和数据导入，移除了模拟作答下载入口。

## 本地开发

建议使用 Python 3.11 或 3.12 与 Node.js 22。以下命令在 PowerShell 下使用，两个终端都从仓库根目录开始。应用会在本机创建自己的数据目录。

### 后端

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e .
$env:AUTH_ENABLED = 'true'
$env:SHUJIAN_EMAIL_MODE = 'legacy'
.\.venv\Scripts\python.exe -m uvicorn deeptutor.api.main:app --host localhost --port 8001
```

### 前端

```powershell
Set-Location web
npm ci --legacy-peer-deps
$env:DEEPTUTOR_API_BASE_URL = 'http://localhost:8001'
$env:DEEPTUTOR_AUTH_ENABLED = 'true'
$env:NEXT_PUBLIC_AUTH_ENABLED = 'true'
npm run dev -- --hostname localhost
```

访问 [本地登录页](http://localhost:3000/login)。可在前端目录运行 `npm run test:node` 核验注册方式及模型保存逻辑。构建命令为 `npm run build`，需要访问项目使用的字体服务。

## 账号和模型

- 在空数据目录且没有预置管理员时，首个账号将获得管理员身份。请先在本机完成管理员初始化，再决定是否对其他人提供注册入口。
- `SHUJIAN_EMAIL_MODE=legacy` 使用用户名或邮箱与密码注册，无邮件验证和邮件找回。`closed` 关闭自助注册。教师申请需单独授权。
- 普通用户默认没有共享大语言模型授权，可以在个人设置里配置兼容接口。连接测试与实际请求可能消耗服务商额度。请仅在自己的账号中填写密钥。
- 源码不含站点部署参数、账号和密钥、用户空间、测验数据、私人课件、构建结果、端到端测试和运营记录。未打包第三方可选子模块。独立部署时请自行配置服务、持久化存储和网络访问。

## 许可

请保留 [LICENSE](LICENSE) 及 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。上游项目为 [DeepTutor](https://github.com/HKUDS/DeepTutor)。

