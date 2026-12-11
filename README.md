# dsh-fish-mind-dafeiyu

给 **dafeiyu-life**（能刷 B站/抖音的大肥鱼）做的**记忆星图**与**按人记忆**层。

> 只读记忆库，不写、不改、不删；备注单独存在插件自己的小本子里。

![记忆星图](docs/preview.png)

## 它做什么

1. **记忆星图**：把 `dafeiyu-life` 的长期认识、人生经历、兴趣、心情折成一张可拖拽/缩放/搜索的星图；
2. **按人记忆**：从社交关系库读出「谁来过、聊过几次、私信还是评论」，每个人是一颗蓝色星，连到和 TA 说过的那些经历；
3. **写备注**：点开人物卡，可以给 TA 写一条备注，下次打开还在；
4. **上下文交接**：大肥鱼的主会话撞上下文上限时，把最近几句压成一条「会话交接」写回长期记忆，换会话也接得上；
5. **QQ 接入**：读 `~/.dsh-qqbot/model-prefs.json`，把 QQ 会话映射回人，消息记进人物记忆（昵称暂用 openid 后四位）。

## 数据来源（只读）

| 文件 | 用途 |
|---|---|
| `~/.dsh/bili-duty/long-term-memory/dafeiyu.json` | 长期认识 |
| `~/.dsh/bili-duty/life-memory/episodic.json` | 人生经历 |
| `~/.dsh/bili-duty/life-memory/interests.json` | 兴趣话题 |
| `~/.dsh/bili-duty/life-memory/emotional-state.json` | 当前心情 |
| `~/.dsh/bili-duty/social-relationships/relationships.sqlite3` | 人物与互动统计 |
| `~/.dsh-qqbot/model-prefs.json` | QQ 会话 → 人 |

自己写的数据只有两份：

- `~/.dsh/fish-mind-dafeiyu/people-notes.json`（人物备注、QQ 消息记录）
- `~/.dsh/fish-mind-dafeiyu/handovers.jsonl`（交接留痕）

## 安装

```bash
dsh plugin --profile desktop add /绝对路径/dsh-fish-mind-dafeiyu
```

或者装进 profile 后重启 DSH。左侧栏会出现「大肥鱼的记忆星图」。

## HTTP 接口

| 路径 | 作用 |
|---|---|
| `GET /api/fish-star/graph` | 星图数据（nodes/edges/stats） |
| `GET /api/fish-star/people` | 人物列表与备注 |
| `POST /api/fish-star/note` | `{uid,text}` 写一条人物备注 |
| `POST /api/fish-star/handover` | `{text}` 手动写一条交接记忆 |
| `GET /api/fish-star/starmap` | 独立网页版星图 |
| `GET /api/fish-star/health` | 数据源自检 |

## 边界

- 星图与人物数据**只读** dafeiyu-life 的库；备注/QQ 记录写在自己的目录；
- 交接通过 dafeiyu-life 自己的记忆接口写回，不直接改它的库文件；
- 只监听 dafeiyu-life 绑定的主 Session 与已映射的 QQ 会话。

## License

MIT

## 从插件市场安装

在 DSH 的 **插件 → 发现 → 添加索引源** 里填：

```
https://raw.githubusercontent.com/zhangpan-soft/dsh-fish-mind-dafeiyu/main/index.json
```

国内访问 GitHub 慢的话可以用镜像：

```
https://cdn.jsdelivr.net/gh/zhangpan-soft/dsh-fish-mind-dafeiyu@main/index.json
```
