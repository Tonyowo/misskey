# WowCool 前端部署资源保留

适用于现有 rc2 增量发布目录。只管理 Vite 文件及部署上传临时文件，不管理数据库、用户媒体、业务配置、源码、依赖、后端或系统备份。

服务器使用 UTC，当前部署用户的 crontab 每天 19:17 调用 run-retention.sh（北京时间次日 03:17）。脚本使用低 CPU、磁盘优先级，限时 12 分钟。按星期轮换七份日志，异常退出时记录到系统日志 wowcool-retention。

## 检查和暂停

在部署用户下执行，脚本默认只读预演。PAUSE 可阻止后续任务，正在运行的任务在下一批检查时停止。

```sh
cd "$HOME/wowcool-prep/rc2/retention"
python3 -B retention.py
ls -lt run-*.log
touch PAUSE
# 确认要恢复定时任务后执行
rm PAUSE
```

手动执行正式任务可调用 /bin/sh run-retention.sh。先检查当天日志，避免重复执行覆盖记录。停用时只移除当前用户 crontab 中对应的两行，不要直接还原旧 crontab 覆盖其他任务。

## 版本和发布约束

- 当前清单、服务进程的实际目录和返回的入口必须一致。从当前 manifest.json 沿 previous-manifest.json 追溯到已固定的首个版本。最近三个正式版本始终保护，检查原始资源 SHA-256 及压缩副本是否存在。其余正式版本在被替换后至少保留 30 天。待发布清单的文件也受保护。
- 每次发布使用独立目录，保留 candidate/new.json、candidate/manifest.json、previous-manifest.json、activation.log 和增量包 new.xz。catalog.json 首次登记的版本先保护一个周期。版本链分叉、回滚、清单变更、服务切换或校验失败时停止。变更部署根目录或发布格式时先暂停并重新核验脚本的路径、锚点和清单规则，勿直接清空目录或 catalog.json。
- 发布、补传和回滚须与清理共用排他锁。下方命令以 deploy.sh 代表实际部署脚本。跨多个 SSH 会话操作时应先建立 PAUSE 并等锁释放，完成后再恢复。不要只根据电脑本地保存的历史路径并集生成增量包。以服务器现存文件及哈希为准，缺少的资源重新上传，切换前逐项核对完整新清单。
- 只回收过期清单中不再共享、归档可核验、恰有两个匹配硬链接的 JS/CSS 及对应压缩副本。跳过正在打开的文件、未知链接和无法确认归属的文件。每轮最多 10000 组，每批 250 组。保留增量归档和发布清单。两天后仅清理可与完整归档逐字节匹配的四段上传分片及匹配资源哈希的 check.asset。
- 回滚前核验目标清单和资源。回滚造成链分叉后，保留暂停状态并复核历史，不能依靠清理脚本执行回滚。

```sh
flock -n "$HOME/wowcool-prep/rc2/retention/lock" /bin/sh ./deploy.sh
```

## 隔离回归

在 scripts/wowcool 下运行 python3 -B test_retention.py。测试仅使用临时目录，真实文件描述符测试依赖 Linux procfs。正式目录禁止通过修改时钟或伪造激活记录来测试到期回收。
