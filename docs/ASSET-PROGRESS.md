# 猫娘小屋世界 · V2 开发状态

> 当前开发进度：V2-only。连续住宅、家具编辑、近身互动、独立调试前后端和
> 文档索引已完成。文档总览见 [`README.md`](./README.md)。

本仓库当前只维护 V2 连续住宅。旧页面、旧脚本和旧版专用素材已经移除，不再提供
兼容入口。

## 当前入口

- 插件面板：`static/house-v2/index.html`
- 本地调试：双击仓库根目录的 `start-dev.bat`
- 本地后端：`tools/dev/standalone_server.py`
- 世界数据：`static/world.json`
- 家具构建：`static/iso-room.js`、`static/vendor/furniture/assets.js`
- 全屋场景：`static/house-v2/cabin-house.js`

本地调试服务同时提供前端静态文件、真实的 `CabinSessionStore` 后端和宿主兼容
`/runs` 接口，不依赖 N.E.K.O 宿主。调试存档写入 `data/dev-saves/`，该目录不进入
Git。

## 住宅空间

- 玄关、客厅、卧室、厨房、卫生间和阳台位于同一套连续 Three.js 场景。
- 家具是独立实体，具有真实尺寸、落地锚点、接触阴影、碰撞和互动站位。
- 客厅按电视、茶几和沙发围合；厨房按操作台、水槽、灶台、冰箱和餐桌分区。
- 门洞拥有独立导航通道，角色会经过真实门位，不会跨墙或瞬移。
- 近墙会在相机方向自动切为透明，后墙、窗框、窗帘和室内材质保持可见。

## 家具与电器

- 当前住宅共 48 件独立家具实体。
- 床、衣柜、书桌、书架、沙发、电视、厨房和卫浴等 24 类物件使用 Kenney
  Furniture Kit 2.0 的 25 个 CC0 GLB；加载器统一配色、居中、落地并归一化尺寸。
- 唱片机、懒人沙发、宠物猫及没有可靠对应模型的物件继续使用程序化模型；
  单件 GLB 缺失或构建失败也会自动回退，不影响其他家具。
- 十件小家电具有独立碰撞和互动：微波炉、电饭煲、电热水壶、空气炸锅、咖啡机、
  空气净化器、扫地机器人、吹风机、台灯和加湿器。
- 厨房电器放在真实支撑台面；互动时角色优先走到台面前沿。
- 编辑模式支持拖动、旋转、单件复位和整房复位。
- 家具位置使用 0.25 米网格吸附，并依据真实模型尺寸贴墙；90° 放不下时会尝试
  180°。

## 角色与交互

- 住宅角色使用 `static/assets/models/yui.vrm`。
- 浏览器保留 142 根骨骼、眨眼、眼动、口型和 30 根手指骨。
- 移动方向与身体朝向一致；髋膝踝由角色骨长驱动，手臂反向摆动。
- 头发、裙片和尾巴具有弹簧惯性。
- 头部支持抬头、低头、点头、歪头和自然空闲观察。
- 床、沙发、坐垫和浴缸会把角色平滑带入实体工作面，动作结束后回到站位。
- 宠物猫是实体对象，角色必须先走到阳台猫旁才能抚摸或抱起。

## 视觉与材质

- 六间住宅各有独立墙面和地面材质，包含 normal 与 roughness 贴图。
- 墙面具有护墙板、腰线、踢脚线、窗框和窗帘。
- 家具使用柔和接触阴影，墙面有画框、书架、挡水砖和毛巾杆。
- 高画质档启用 HalfFloat HDR、4×MSAA、Bloom、ACES、粉彩分级和轻暗角。
- 低画质档可通过 `?q=low` 关闭阴影与后处理。

## 当前素材

运行时只保留 V2 需要的内容：

- `static/assets/models/`：Yui 模型和动作参考。
- `static/assets/cat/`：猫娘动作兜底图。
- `static/assets/materials/walls/`：六套墙面颜色、法线和粗糙度。
- `static/assets/materials/floors/`：六套地面材质。
- `static/vendor/three/`：固定版本 Three.js r170、本地模块和 MIT 许可。
- `static/vendor/furniture/`：Kenney Furniture Kit 2.0 的 25 个精选 GLB、加载器和
  CC0 许可；来源压缩包 SHA-256 已记录。
- `art-source/furniture/five-view/`：15 张卧室、客厅、书房、阳台和家电五视图设计稿，
  只作为后续建模源，不进入运行时。

项目原创房间、家具、UI 和开发素材的著作权归 `miaoluoxue` 所有，原创内容按
Apache-2.0 授权。Yui 角色模型、动作数据和派生外观归
[N.E.K.O 宿主项目](https://github.com/Project-N-E-K-O/N.E.K.O) 所有，不适用本项目
Apache-2.0。第三方组件继续使用各自许可，详见
[`ASSET-RIGHTS.md`](./ASSET-RIGHTS.md) 和
[`../THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md)。

## 验收记录

- 48 件家具在房间边界内，互不重叠。
- 48/48 件家具都能从住宅中枢走到合法互动点。
- 25 个 GLB 和 24 个家具构建器在浏览器中全部加载成功，无控制台警告或异常。
- 24 个第三方构建器均通过落地和正尺寸检查；书桌、厨房和卫浴台面保持原支撑高度。
- 十件家电均保持独立模型、碰撞、拖动和存档身份。
- 厨房和卫生间门洞寻路通过。
- 卧床上步、沙发入座、宠物猫互动和微波炉台面互动均完成浏览器实测。
- 六间房在 1280×720 使用独立机位完成门位、落点与遮挡检查。
- 独立家具、家电五视图已按卧室、客厅、书房、阳台分组归档。
- `pytest` 50 passed，Ruff、V2 JavaScript 语法检查和 `git diff --check` 通过。

最终总览：

- `docs/images/showcase/v2-kenney-furniture-overview.png`
- `docs/images/showcase/v2-kenney-furniture-kitchen.png`
- `docs/images/showcase/v2-six-room-layout-final.png`
- `docs/images/showcase/v2-home-overview-final.png`

## 下一阶段

1. 压缩 51 MB 的 `yui.vrm`，保持骨骼、表情、口型和物理节点不丢失。
2. 为卧床、倚靠、拿取和吹发补充专属关键帧。
3. 将家具目录扩展成可新增与收纳的家具库。
4. 继续深化室外的交互和行走验收。
