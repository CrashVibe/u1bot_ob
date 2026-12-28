# U1Bot 模版仓库

本仓库包含了 U1Bot 的模板项目

## 使用教程

<https://koishi.chat/manual/starter/boilerplate.html>

## 运行与检查

使用 Bun 1.5.0。按 `koishi.yml` 配置本地环境变量、数据库及 Redis，再用 `bun run dev` 开发、`bun run start` 启动。没有私有子模块权限时，停用配置中的 `@u1bot/aichat`。控制台默认未鉴权，不要对公网开放。

- `bun fmt` 格式化，`bun fmt --check` 检查格式，`bun lint` 执行类型感知检查。私有子模块独立管理格式与 lint。
- `bun check` 检查已检出的插件源码；`bun run build` 通过 Yakumo 生成声明和前端资源，含私有插件时会构建其控制台面板。
- `bash external/harbor/scripts/check.sh` 使用临时 PostgreSQL 和真实 Chromium，需将 PostgreSQL 服务端工具加入 PATH。

公开发布包不含 `.env`、运行数据、私有子模块及其配置。解压后用 `bun --bun playwright install chromium --only-shell` 安装浏览器，或用 `CHROMIUM_PATH` 指定可执行文件。Docker 镜像自带 Chromium，发布镜像需设置仓库变量 `DOCKER_REPO` 和 Docker Hub 凭据。

## 依赖版本

在仓库根目录运行 `bun install --frozen-lockfile`，会一并安装已检出的 `external/aichat` 子模块依赖。多个工作区共用的第三方依赖在根 `package.json` 的 `catalog` 中声明版本，各包按原来的依赖类型引用 `"包名": "catalog:"`。内部插件继续用 `workspace:^`。

修改共享版本后运行 `bun install` 更新锁文件；批量升级用 `bun run dep`。升级带补丁的包时同步检查 `patchedDependencies`。主编译器用 TypeScript 7，Vue 编译器单独使用提供 JS API 的 `typescript-js`。
