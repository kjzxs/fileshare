# fileshare（文件快传）

普通 Node.js 版，同 chatwebweb/file-share：单文件 `app.js`，只依赖 `pg`，可直接部署到 Simafri。

上传文件，拿到 6 位取件码；凭码或分享链接即可下载。文件存在 Postgres 的 `BYTEA` 字段里。

## 能做什么

- 上传文件（单个不超过 10 MB），自动生成 6 位取件码
- 打开 `https://你的域名/f/取件码` 下载原文件，下载次数会 +1
- 首页列出全部文件：名字、大小、上传时间、下载次数、取件码，可复制链接、删除
- 总容量上限 2 GB

## 运行

需要一个 Postgres，并设置环境变量：

- `DATABASE_URL`：Postgres 连接串（必填）
- `PORT`：监听端口（默认 3000，平台注入时自动使用）
- `DATABASE_SSL=1`：需要 SSL 时开启

```bash
npm install
DATABASE_URL=postgres://... npm start
```

首次请求时自动建表 `file_share_files`，无需迁移。

## 接口

- `GET /` — 首页
- `GET /api/files` — 文件列表
- `POST /api/upload` — 上传，请求头 `x-file-name` 为 URL 编码的文件名，body 为文件内容
- `GET /f/:code` — 按取件码下载
- `DELETE /api/files/:code` — 删除文件
