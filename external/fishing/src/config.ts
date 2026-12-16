import { Schema } from "koishi";

import { type FishingRodLevel, type FishingRodConfig, FishQuality, type QualityConfig } from "./types";

export interface Config {
  /** 基础权重增加值 (指数函数) */
  base_weight_increase: number;
  /** 最大权重，超过此值将被限制 */
  max_weight: number;
  /** 钓鱼冷却时间，单位秒 */
  fishing_cooldown: number;
  /** 鱼竿等级配置 */
  fishing_rods: Record<FishingRodLevel, FishingRodConfig>;
  /** 鱼竿降级事件配置 */
  downgrade_events: {
    /** 导致降级的倒霉鱼名称 */
    bad_fish_names: string[];
    /** 连续钓到低品质鱼的降级阈值 */
    consecutive_bad_threshold: number;
    /** 不活跃天数导致降级 */
    inactivity_days: number;
  };
  // 渔具店道具价格配置
  shop_items: {
    lucky_bait: number;
    protection_rope: number;
    super_bait: number;
  };
}

export const Config: Schema<Config> = Schema.object({
  base_weight_increase: Schema.number().default(1.9).description("基础权重增加值 (指数函数)"),
  max_weight: Schema.number().default(1000).description("最大权重，超过此值将被限制"),
  fishing_cooldown: Schema.number().default(15).description("钓鱼冷却时间，单位秒"),

  fishing_rods: Schema.object({
    normal: Schema.object({
      name: Schema.string().default("normal").description("鱼竿内部标识符"),
      display: Schema.string().default("普通").description("鱼竿显示名称"),
      upgrade_requirement: Schema.number().default(50).description("升级到下一级鱼竿所需的钓鱼次数"),
      quality_bonus: Schema.object({
        rotten: Schema.number().default(1.08).description("腐烂品质鱼类的权重加成系数"),
        moldy: Schema.number().default(1.05).description("发霉品质鱼类的权重加成系数"),
        common: Schema.number().default(0.98).description("普通品质鱼类的权重加成系数"),
        golden: Schema.number().default(0.9).description("金品质鱼类的权重加成系数"),
        void: Schema.number().default(0.75).description("虚空品质鱼类的权重加成系数"),
        hidden_fire: Schema.number().default(0.6).description("隐火品质鱼类的权重加成系数")
      }).description("各品质鱼类的权重加成"),
      downgrade_probability: Schema.number().default(0.02).description("鱼竿降级的基础概率"),
      special_fish_bonus: Schema.number().default(1).description("特殊鱼类的概率加成系数")
    }).description("普通鱼竿配置"),
    silver: Schema.object({
      name: Schema.string().default("silver").description("鱼竿内部标识符"),
      display: Schema.string().default("银").description("鱼竿显示名称"),
      upgrade_requirement: Schema.number().default(150).description("升级到下一级鱼竿所需的钓鱼次数"),
      quality_bonus: Schema.object({
        rotten: Schema.number().default(1.0).description("腐烂品质鱼类的权重加成系数"),
        moldy: Schema.number().default(1.0).description("发霉品质鱼类的权重加成系数"),
        common: Schema.number().default(1.0).description("普通品质鱼类的权重加成系数"),
        golden: Schema.number().default(1.0).description("金品质鱼类的权重加成系数"),
        void: Schema.number().default(1.0).description("虚空品质鱼类的权重加成系数"),
        hidden_fire: Schema.number().default(1.0).description("隐火品质鱼类的权重加成系数")
      }).description("各品质鱼类的权重加成"),
      downgrade_probability: Schema.number().default(0.015).description("鱼竿降级的基础概率"),
      special_fish_bonus: Schema.number().default(1.1).description("特殊鱼类的概率加成系数")
    }).description("银鱼竿配置"),
    gold: Schema.object({
      name: Schema.string().default("gold").description("鱼竿内部标识符"),
      display: Schema.string().default("金").description("鱼竿显示名称"),
      upgrade_requirement: Schema.number().default(300).description("升级到下一级鱼竿所需的钓鱼次数"),
      quality_bonus: Schema.object({
        rotten: Schema.number().default(0.98).description("腐烂品质鱼类的权重加成系数"),
        moldy: Schema.number().default(0.99).description("发霉品质鱼类的权重加成系数"),
        common: Schema.number().default(0.99).description("普通品质鱼类的权重加成系数"),
        golden: Schema.number().default(1.05).description("金品质鱼类的权重加成系数"),
        void: Schema.number().default(1.1).description("虚空品质鱼类的权重加成系数"),
        hidden_fire: Schema.number().default(1.15).description("隐火品质鱼类的权重加成系数")
      }).description("各品质鱼类的权重加成"),
      downgrade_probability: Schema.number().default(0.01).description("鱼竿降级的基础概率"),
      special_fish_bonus: Schema.number().default(1.25).description("特殊鱼类的概率加成系数")
    }).description("金鱼竿配置"),
    holy: Schema.object({
      name: Schema.string().default("holy").description("鱼竿内部标识符"),
      display: Schema.string().default("圣物").description("鱼竿显示名称"),
      upgrade_requirement: Schema.number().default(500).description("升级到下一级鱼竿所需的钓鱼次数"),
      quality_bonus: Schema.object({
        rotten: Schema.number().default(0.95).description("腐烂品质鱼类的权重加成系数"),
        moldy: Schema.number().default(0.97).description("发霉品质鱼类的权重加成系数"),
        common: Schema.number().default(0.98).description("普通品质鱼类的权重加成系数"),
        golden: Schema.number().default(1.1).description("金品质鱼类的权重加成系数"),
        void: Schema.number().default(1.15).description("虚空品质鱼类的权重加成系数"),
        hidden_fire: Schema.number().default(1.25).description("隐火品质鱼类的权重加成系数")
      }).description("各品质鱼类的权重加成"),
      downgrade_probability: Schema.number().default(0.008).description("鱼竿降级的基础概率"),
      special_fish_bonus: Schema.number().default(1.5).description("特殊鱼类的概率加成系数")
    }).description("圣物鱼竿配置"),
    void: Schema.object({
      name: Schema.string().default("void").description("鱼竿内部标识符"),
      display: Schema.string().default("虚空").description("鱼竿显示名称"),
      upgrade_requirement: Schema.number().default(-1).description("升级到下一级鱼竿所需的钓鱼次数（-1表示最高级）"),
      quality_bonus: Schema.object({
        rotten: Schema.number().default(0.88).description("腐烂品质鱼类的权重加成系数"),
        moldy: Schema.number().default(0.92).description("发霉品质鱼类的权重加成系数"),
        common: Schema.number().default(0.95).description("普通品质鱼类的权重加成系数"),
        golden: Schema.number().default(1.18).description("金品质鱼类的权重加成系数"),
        void: Schema.number().default(1.3).description("虚空品质鱼类的权重加成系数"),
        hidden_fire: Schema.number().default(1.5).description("隐火品质鱼类的权重加成系数")
      }).description("各品质鱼类的权重加成"),
      downgrade_probability: Schema.number().default(0.005).description("鱼竿降级的基础概率"),
      special_fish_bonus: Schema.number().default(2).description("特殊鱼类的概率加成系数")
    }).description("虚空鱼竿配置（最高级）")
  }).description("鱼竿等级配置"),

  downgrade_events: Schema.object({
    bad_fish_names: Schema.array(Schema.string())
      .default([
        "996福报鱼",
        "抑郁emo鱼",
        "当众社死鱼",
        "纯纯大怨种鱼",
        "Monday Blue鱼",
        "破产倒闭鱼",
        "考公上岸失败鱼",
        "跳票延期鱼",
        "咸鱼本鱼",
        "破防龙虾"
      ])
      .description("可能导致鱼竿降级的倒霉鱼名称列表"),
    consecutive_bad_threshold: Schema.number().default(8).description("连续钓到低品质鱼的降级阈值"),
    inactivity_days: Schema.number().default(7).description("不活跃天数导致降级")
  }).description("鱼竿降级事件配置"),

  shop_items: Schema.object({
    lucky_bait: Schema.number().default(20).description("幸运饵料价格"),
    protection_rope: Schema.number().default(50).description("保护绳价格"),
    super_bait: Schema.number().default(80).description("超级鱼饵价格")
  }).description("渔具店道具价格配置")
});

export const FISH_CONFIG: Record<FishQuality, QualityConfig> = {
  [FishQuality.rotten]: {
    name: "rotten",
    display: "腐烂",
    weight: 20,
    price: 0.05,
    lengthRange: [15, 45],
    fishes: [
      {
        name: "996福报鱼",
        prompt: "又是 996，又是福报。你钓到了资本家的眼泪"
      },
      {
        name: "摆烂摸鱼",
        prompt: "带薪钓鱼，鱼也带薪上钩。这钱到底谁在赚"
      },
      {
        name: "废物螃蟹",
        prompt: "「我就是废物，你有意见？」好凶的废物"
      },
      { name: "咸鱼本鱼", prompt: "翻了个身，另一面也是咸的" },
      { name: "破防龙虾", prompt: "还没下锅就红温了" },
      {
        name: "emo海星",
        prompt: "五只角，没一只翘得起来"
      },
      { name: "空心大白鲨", prompt: "敲一敲，听个响。好听吗？好听就是好头" },
      {
        name: "社死触手怪",
        prompt: "八只手，七只捂脸，还有一只在撤回消息"
      },
      { name: "躺平海参", prompt: "它连上钩都是躺着的" },
      {
        name: "熬夜猝死鱼",
        prompt: "劝人早睡那条消息就是它凌晨三点发的"
      },
      {
        name: "过期老坛酸菜鱼",
        prompt: "这条过期了，别惦记那包酸菜了"
      },
      { name: "纯纯大怨种鱼", prompt: "它以为鱼饵是免费试吃" },
      { name: "抑郁emo鱼", prompt: "它今天不想说话，陪它待会儿吧" },
      {
        name: "低电量焦虑鱼",
        prompt: "还剩 1%，它连尾巴都不敢摆"
      },
      { name: "外卖凉了鱼", prompt: "您的骑手已到达附近。附近指的是同一片海域" },
      { name: "毒河豚", prompt: "这条有毒，别吃" },
      { name: "瘪了的气球鱼", prompt: "刚才还圆滚滚的，怎么一上岸就漏气" },
      { name: "已读不回鱼", prompt: "对方正在输氧中…" },
      { name: "拖延症晚期鱼", prompt: "它说马上就来。嗯，昨天说的" },
      { name: "闹钟无视鱼", prompt: "第九个闹钟是你的鱼钩" },
      { name: "社畜007鱼", prompt: "我还以为是特工，原来是没下班" },
      { name: "吃土西北风鱼", prompt: "今天西北风管够，它又省了一顿" },
      {
        name: "当众社死鱼",
        prompt: "它刚跟鱼群吹完牛，说自己绝不上钩"
      },
      {
        name: "Monday Blue鱼",
        prompt: "周一钓的鱼，到周五才缓过来"
      },
      { name: "破产倒闭鱼", prompt: "我看了下，确实是鱼额不足" }
    ]
  },
  [FishQuality.moldy]: {
    name: "moldy",
    display: "发霉",
    weight: 15,
    price: 0.08,
    lengthRange: [20, 150],
    fishes: [
      {
        name: "计算机二级鱼",
        prompt: "精通 Excel，擅长把 1-2 变成 1 月 2 日"
      },
      { name: "过期优惠券鱼", prompt: "昨天满 300 减 30，今天满脸遗憾" },
      { name: "简历投了没回音鱼", prompt: "投了 100 份简历，唯一捞它的人是你" },
      { name: "路由器信号弱鱼", prompt: "正在连鳍…" },
      { name: "自习室占座鱼", prompt: "空座上放本书，空钩上放条鱼，合理" },
      {
        name: "专科学历鱼",
        prompt: "它简历上写着，擅长在水下独立工作"
      },
      {
        name: "i人社恐鱼",
        prompt: "它想等群里没人了再上岸"
      },
      {
        name: "Hello World鱼",
        prompt: 'printf("Hello, Fishing World!");'
      },
      {
        name: "Kobe 鱼",
        prompt: "这一下咬钩，压哨了"
      },
      { name: "404页面走丢鱼", prompt: "404 Not Found，200 鱼 OK" },
      {
        name: "UI还原度0%鱼",
        prompt: "设计稿是美人鱼，上线只剩鱼"
      },
      { name: "锦鲤转运鱼", prompt: "转运成功。它的好运转给你了，不然怎么被你钓着的" },
      { name: "日式鳗鱼饭", prompt: "它看见米饭就往后退" },
      { name: "挪威的森林鲭鱼", prompt: "名字听着像本书，翻开全是鱼刺" },
      {
        name: "三文鱼刺身",
        prompt: "这条怎么连芥末都带来了"
      },
      { name: "内卷985鱼", prompt: "别的鱼还没醒，它已经游完三圈了" },
      {
        name: "ChatGPT替代鱼",
        prompt: "作为一条语言模型，我不能上钩。不过我可以为你模拟上钩"
      },
      {
        name: "第三方API寄了鱼",
        prompt: "请求超时。我再捞一下……坏了，这次真捞到鱼了"
      },
      {
        name: "debug到天亮鱼",
        prompt: "鱼是对的，错的是钩子（少了个右括号"
      },
      {
        name: "PTSD逃避鱼",
        prompt: "它绕开了鱼线，没绕开鱼饵"
      },
      {
        name: "独居老人鱼",
        prompt: "它把攒了好久的笑话讲给你听了"
      },
      {
        name: "考公上岸失败鱼",
        prompt: "笔试没过，靠你破格上岸了"
      },
      {
        name: "跳票延期鱼",
        prompt: "说好下个版本见，你倒是提前把它钓出来了"
      },
      { name: "ICU加护病房鱼", prompt: "先让它缓缓，别急着拍照" },
      { name: "死鱼眼麻木鱼", prompt: "看着没反应，尾巴倒是偷偷动了一下" }
    ]
  },
  [FishQuality.common]: {
    name: "common",
    display: "普通",
    weight: 100,
    price: 0.1,
    lengthRange: [1, 30],
    fishes: [
      {
        name: "尚方宝剑",
        prompt: "这东西也算鱼？我得问问闻林"
      },
      { name: "丁真鱼", prompt: "鉴定为：纯真野生鱼" },
      { name: "早八迟到鱼", prompt: "「老师我到了」\n「那你倒是从别人背包里出来啊」" },
      { name: "深夜泡面鱼", prompt: "它在等面泡好，你在等它上钩" },
      { name: "阳台晒太阳鱼", prompt: "它给自己翻了个面，说要晒匀点" },
      { name: "地铁早高峰鱼", prompt: "请先下后上，别挤！说你呢，沙丁鱼" },
      { name: "菜市场砍价鱼", prompt: "它已经替你把价砍下来了。等下，你才是卖家啊" },
      {
        name: "鱼",
        prompt: "闻林给它起名那天，应该是急着下班"
      },
      { name: "河", prompt: "河累了，休息一下……等会儿，你钓到了一条河？！", prompt_only: true },
      {
        name: "阳光开朗鱼",
        prompt: "嫌疑人有五条鱼，它负责阳光开朗"
      },
      {
        name: "转运锦鲤",
        prompt: "是你钓到了锦鲤，还是它挑中了你"
      },
      { name: "海底捞水母", prompt: "快把生日藏好，它带着灯牌游过来了" },
      { name: "天使虾", prompt: "我还以为那两片小翅膀是鳍" },
      {
        name: "深海鲭鱼",
        prompt: "它说水面比想象中亮多了"
      },
      { name: "澳洲龙虾", prompt: "游了这么远，最后栽在你这点饵上" },
      {
        name: "挪威三文鱼",
        prompt: "它说自己没迷路，只是想换片海"
      },
      { name: "yee鱼", prompt: "别的鱼吐泡泡，它吐了个 yee" },
      { name: "supper面筋鱼", prompt: "鱼没烤，面筋先串场了" },
      { name: "大草原草鱼", prompt: "它说想去草原，我觉得它误会了自己的名字" },
      { name: "青岛青鱼", prompt: "来，连着念三遍，青岛青鱼" },
      { name: "胖头鳙鱼", prompt: "难怪咬钩这么慢，光转头就要半天" },
      { name: "派大星", prompt: "「喂，是蟹堡王吗？」\n「不，是派大星」" },
      { name: "日本鳗鱼", prompt: "它游过的路线比我的签名还绕" },
      {
        name: "老干妈海参",
        prompt: "它自己带了辣酱，我没让它带"
      },
      { name: "红烧鲷鱼", prompt: "它一听见「料理」就不吭声了" },
      { name: "白鲢鱼", prompt: "一群鱼里最安静的那条，还是被你瞧见了" },
      {
        name: "大马哈鱼",
        prompt: "原本打算洄游，游着游着忘了回哪儿了"
      },
      {
        name: "龙利鱼柳",
        prompt: "怎么来的时候就只剩鱼柳了"
      },
      { name: "小黄花鱼", prompt: "鳞片上那点黄，还挺好认的" },
      { name: "中华田园鱼", prompt: "名字随便，花纹倒是独一份" },
      {
        name: "康师傅红烧牛肉面鱼",
        prompt: "我找了半天，牛肉呢"
      },
      { name: "沙雕鱼", prompt: "它刚游过去，又倒着游回来跟你打招呼" },
      {
        name: "无语子鱼",
        prompt: "输入了 60 秒，发来一个「。」"
      },
      {
        name: "摸鱼的鱼",
        prompt: "你在摸鱼，它也在摸鱼。建议你俩统一一下口供"
      },
      {
        name: "海洋馆逃犯",
        prompt: "我有个很坏的想法，你试试发「捐鱼」"
      },
      {
        name: "暴躁小龙虾",
        prompt: "它说没生气，钳子都快把鱼线剪了"
      },
      {
        name: "咋就睡不着鱼",
        prompt: "数到第几只羊了，怎么还醒着"
      },
      {
        name: "滴滴出行鱼",
        prompt: "「您好，请核对尾号」「我就一条尾巴啊」"
      }
    ]
  },
  [FishQuality.golden]: {
    name: "golden",
    display: "金",
    weight: 8,
    price: 0.15,
    lengthRange: [125, 800],
    fishes: [
      { name: "锦上添花鱼", prompt: "都金灿灿的了，它还想再添朵花" },
      { name: "月薪打工人鱼", prompt: "工资到账的时候是金鱼，交完房租变金鱼藻" },
      { name: "周末躺赢鱼", prompt: "别的鱼还在抢饵，它躺着就上来了" },
      { name: "限量发售鱼", prompt: "「全网仅剩最后一条」这话它上周就说过" },
      {
        name: "林北鱼商",
        prompt: "学林北卖鱼，走十年弯路"
      },
      {
        name: "甲鱼大补",
        prompt: "甲鱼：我大补。乙鱼：那我呢"
      },
      {
        name: "医美变美鱼",
        prompt: "它说只动了一点点，鳞片全换成金的了"
      },
      { name: "四川话林北鱼", prompt: "钓都钓起来了，你还想爪子嘛" },
      {
        name: "可爱小杂鱼~♡",
        prompt: "杂鱼杂鱼♡ 等下，怎么我是金的"
      },
      {
        name: "emo痛苦鲑鱼",
        prompt: "它说金色是天生的，心情另算"
      },
      {
        name: "传说钓鱼竿",
        prompt: "钓竿得竿。我就问你这算不算钓鱼竿"
      },
      { name: "大闸蟹", prompt: "它横着走，进图鉴也非要横着进" },
      { name: "蒲烧鳗鱼", prompt: "那层酱亮得我差点认成金鳞" },
      { name: "佩佩蛙", prompt: "头一次见表情包原图是活的" },
      { name: "豹猫鱼", prompt: "耳朵像猫，尾巴像鱼。行，算鱼" },
      { name: "果冻水母", prompt: "先别量，等它弹完" },
      { name: "波士顿龙虾", prompt: "这么大一对钳子，偏偏解不开鱼线" },
      {
        name: "深海鲭鱼",
        prompt: "原来深海里也有这么亮的颜色"
      },
      {
        name: "毒河豚料理",
        prompt: "听名字就知道，这道菜我可不敢推荐"
      },
      { name: "钻石岩鱼", prompt: "刚才水底一闪一闪的就是它" },
      { name: "深海乌贼", prompt: "这条的评语是它自己写的：██████" },
      {
        name: "凡尔赛鱼",
        prompt: "「好烦，想当条普通鱼都这么难」"
      },
      { name: "派大星", prompt: "喂，是蟹堡王吗？不是，是尊贵的黄金会员派大星" },
      {
        name: "空心粉鱼",
        prompt: "怪不得轻，里面是空的"
      },
      {
        name: "本格蓝鳍金枪鱼",
        prompt: "它一转身，后面那群鱼全让路了"
      },
      { name: "finale压轴鱼", prompt: "它非要等你以为没戏了才出场" },
      { name: "纯金金条鱼", prompt: "我差点按根数了，还好它甩了下尾巴" },
      { name: "锦鲤", prompt: "这条要是我钓的，我肯定舍不得卖" },
      { name: "超频显卡水母", prompt: "我说怎么水温高了，原来是它在超频" },
      { name: "网红带货鱼", prompt: "家人们，今天这条鱼我直接给大家上链接。诶谁上的钩" },
      { name: "金闪闪土豪鱼", prompt: "闪得我把长度又核了一遍" },
      {
        name: "五一黄金周特产鱼",
        prompt: "问它怎么今天就来了。它说调休"
      }
    ]
  },
  [FishQuality.void]: {
    name: "void",
    display: "虚空",
    weight: 5,
    price: 0.2,
    lengthRange: [800, 4000],
    fishes: [
      { name: "星海漫游鱼", prompt: "它绕了那么多颗星，偏偏在你这儿停了" },
      { name: "时间胶囊鱼", prompt: "里面是十年前的你发来的消息：「在吗」" },
      { name: "回声空间水母", prompt: "喂——喂——喂——\n别喊了，再喊就算复读机了" },
      { name: "折叠空间鲨", prompt: "它把这片海对折了一下，刚好游到你跟前" },
      {
        name: "珊瑚宫心海",
        prompt: "锦囊第 37 条：万一被钓起来，就说一切尽在掌握"
      },
      {
        name: "应急食品派蒙",
        prompt: "派蒙不是应急食品！你先把「料理」那两个字删了"
      },
      { name: "椰羊甘雨", prompt: "人是下班了，甘雨还在后台运行" },
      { name: "纯水精灵BOSS", prompt: "这一整片水都在动，怎么知道哪儿是鱼啊" },
      {
        name: "隐身透明鱼",
        prompt: "鉴于你可能不信，我特地给它拍了张照：［　　　　］"
      },
      {
        name: "深渊乌贼",
        prompt: "它把一小块深海也染黑了"
      },
      {
        name: "传说鳗鱼",
        prompt: "传说里没写它爱吃这种饵啊"
      },
      { name: "激光炮鱼", prompt: "刚才那道光拐了个弯，原来是它" },
      { name: "三文鱼皇帝", prompt: "它要我把名字写在图鉴最上面，想得美" },
      {
        name: "深海夜明珠",
        prompt: "这么深的地方，原来是它在照亮"
      },
      {
        name: "纯粹的「鱼」",
        prompt: "名字前面一个形容词都没有，挺难得"
      },
      { name: "Patrick海星", prompt: "它说换个英文名我就认不出来了" },
      { name: "幽灵闪灵", prompt: "刚还在这儿。哦，又出现了" },
      { name: "佛系咸鱼", prompt: "愿者上钩，躺着也行" },
      {
        name: "赛博朋克鲨鱼",
        prompt: "2077 年的鱼。问了下，闻林那时候还在修 bug"
      },
      {
        name: "反物质湮灭鱼",
        prompt: "我先记下来，省得一眨眼什么都没了"
      },
      {
        name: "薛定谔的量子水母",
        prompt: "在你打开背包之前，它既被卖了又没被卖。别拿「卖鱼 全部」做实验啊"
      },
      { name: "崩坏3rd鱼", prompt: "它说是从休伯利安号那边游过来的" },
      { name: "创世原初鲑鱼", prompt: "先有鱼还是先有海？它说先有闻林建表" },
      {
        name: "异次元鱼",
        prompt: "它那边的人好像管这儿叫异世界"
      },
      {
        name: "社恐珍珠",
        prompt: "它只肯把壳打开一条缝，够看了"
      },
      {
        name: "毒药水母",
        prompt: "坎特蕾拉说是药。嗯，我先打个问号"
      },
      { name: "迷失虚空鱼", prompt: "它找不到来时的路了，先在你这儿待会儿吧" }
    ]
  },
  [FishQuality.hidden_fire]: {
    name: "hidden_fire",
    display: "隐火",
    weight: 3,
    price: 0.2,
    lengthRange: [1000, 4000],
    fishes: [
      { name: "永夜烛火鱼", prompt: "这么黑的地方，就它亮着" },
      { name: "熔金涌泉鱼", prompt: "金色的水还在往上冒，它倒先出来了" },
      { name: "破晓先声鱼", prompt: "天还没亮，它先把海面点着了" },
      {
        name: "黄河之水天上来",
        prompt: "君不见黄河之水天上来，奔流到你包里来"
      },
      {
        name: "MrlingXD",
        prompt: "等等，MrlingXD？！别卖！我还有两个 bug 等他修",
        prompt_only: true
      },
      { name: "闪耀珍珠", prompt: "它一亮，旁边那几条鱼都藏不住了" },
      {
        name: "岩浆水母",
        prompt: "那些红色的线在动，原来是它的触手"
      },
      {
        name: "地狱火龙虾",
        prompt: "它都熟成这个颜色了，还在跟你挥钳子"
      },
      { name: "炸弹河豚", prompt: "它一鼓起来，周围的鱼全散了" },
      { name: "熔岩岩鱼", prompt: "它游过的地方，石头还泛着红" },
      {
        name: "凤凰涅槃鲑鱼",
        prompt: "我都写好「红烧」了，它复活了"
      },
      { name: "火山口特产鱼", prompt: "你这竿到底甩了多远，都到火山口了" },
      {
        name: "核爆珍珠",
        prompt: "我把亮度调低了，还是它最显眼"
      },
      {
        name: "破次元壁鱼",
        prompt: "它说屏幕外面也有个人在摸鱼"
      },
      { name: "烈火燃烧水母", prompt: "看着像一团火，游起来倒慢悠悠的" },
      { name: "炼狱龙虾", prompt: "这只一上岸，旁边的海水都冒泡了" },
      {
        name: "逆天改命转运鱼",
        prompt: "我看谁还敢说你今天的运势不准。抽的凶？那我没说"
      },
      {
        name: "红莲业火鲑鱼",
        prompt: "看清了，像花瓣的那几片是鱼鳍"
      },
      { name: "燃尽之魂鱼", prompt: "只剩一点火星的时候，它又甩了下尾巴" },
      { name: "内心火焰鱼", prompt: "原来那点光是从它心口透出来的" }
    ]
  }
};
