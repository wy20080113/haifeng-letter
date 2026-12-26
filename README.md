# 海风来信

一份给此刻的你的夏日礼物：坐在海边藤椅上的实时 3D 少女，有海风、花草、天气、音乐与互动。

## 永久在线地址

- 3D 互动：https://wy20080113.github.io/haifeng-letter/
- 海报：https://wy20080113.github.io/haifeng-letter/poster/
- 新角色「星梦来信」互动预览（Alf）：https://wy20080113.github.io/haifeng-letter/alf/

## 本地预览
因为使用 ES Modules 和分片模型，不能直接双击 index.html。请在本目录运行：

```powershell
python -m http.server 8766 --bind 127.0.0.1
```

然后访问 http://127.0.0.1:8766/

## 许可
- 角色底模：Project XiaoChun / FireTable，非商业赠送，请勿商用或二次分发底模。
- 扫描植物素材：Poly Haven（CC0）。
- 其余场景、藤椅、动态、文案、海报与视觉设计：本项目原创。

### 新角色 Alf - Silver Palace（星梦来信预览）

“Alf - Silver Palace (3D Model)” (https://sketchfab.com/3d-models/alf-silver-palace-3d-model-7980dd2cb5bd42249afb8922594b19e4) by collector-x (https://sketchfab.com/collector-x), licensed under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).

修改说明：移除了不属于角色的武器、反应堆与行李箱道具；贴图转换为 WebP 并重新打包 glTF；加入程序化骨骼动画、梦幻场景、互动与对白。修改后的 Alf 模型继续按 CC BY-SA 4.0 提供。原许可全文见 `alf/model/license.txt`。

### 星梦新版玩法
- 360° 水平旋转、近顶视角的大范围俯仰、自由缩放与平移：单指/鼠标左键拖动旋转，双指捏合或滚轮缩放，双指/右键拖动平移。
- 「卖个萌」轮流触发三套明显的骨骼动作：猫猫拳举爪、左右歪头小翅膀、举手蹦蹦跳；配专属对白、爱心和暖光。
- 新场景独立建模：云朵兔「糯糯」、三只带表情的四芒星精灵、三只发光小蝴蝶，都会跟随互动一起摇摆、跳跃或加速飞舞。
- 顶部音乐按钮控制背景音乐（复用原站 `music.mp3`）；首次点击任意互动后淡入，可随时暂停/继续。
- 新旧版通过顶部「星梦新版」与「原版 3D」整页切换；各自拥有独立模型、渲染器、动画、音频与状态，不共享运行中的对象。
- 移动端兼容优先：渲染倍率上限保持 1.4（桌面 2），不给角色画布加滤镜、不修改其贴图精度或各向异性，也不向场景添加灯光；新增小伙伴使用无光照材质。避免部分手机/微信内置浏览器中的贴图过曝和动作卡顿。
