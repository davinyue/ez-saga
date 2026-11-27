# 修正 package.json 发布文件清单并清理旧 ESLint 文档

## 背景

- `package.json` 的 `"files"` 字段中历史拼写为 `"typing.d.ts"`，与仓库实际文件 `typings.d.ts` 不一致，导致打包发布时遗漏该文件。
- 仓库已切换为 `oxlint` 并移除 `.eslintrc.js`，旧版 `doc/部分eslint规则说明.md` 已过时冗余。

## 目标

- 修正 `package.json` 中 `"files"` 字段的文件名拼写为 `"typings.d.ts"`。
- 清理过时的 `doc/部分eslint规则说明.md` 及空 `doc/` 目录。

## 范围

- 修改 `package.json`。
- 删除 `doc/部分eslint规则说明.md` 及空的 `doc/` 目录。

## 非目标

- 不修改业务代码、依赖版本或构建配置。

## 关键设计

- 最小必要修改，并通过 `npm pack --dry-run` 直接校验发布包实际包含的文件列表。

## 验收标准

- `package.json` `"files"` 包含 `"typings.d.ts"`。
- `doc/部分eslint规则说明.md` 与空 `doc/` 目录已删除。
- `npm pack --dry-run` 清单中包含 `typings.d.ts` 且构建/lint 正常。

## 任务清单

### 分析

- [x] 确认 `package.json` 拼写错误及 `doc/` 目录内容

### 实施

- [x] 修正 `package.json` `"files"` 中的 `"typings.d.ts"`
- [x] 删除 `doc/部分eslint规则说明.md` 及空 `doc/` 目录

### 验证

- [x] 执行 `npm run build`、`npm run lint` 与 `npm pack --dry-run` 验证发布文件清单（确认包含 `typings.d.ts`）

### 收尾

- [x] 更新进度并归档为 `-done.md`

## 当前进度

- 已全部完成并验证通过。

## 风险与阻塞

- 无。
