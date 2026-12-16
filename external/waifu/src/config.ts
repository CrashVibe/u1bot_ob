import { Schema } from "koishi";

const no_waifu = [
  "找不到对象.jpg",
  "智者不入爱河，寡王一路硕博",
  "今天的风儿好喧嚣，刚牵的红线让它吹跑了",
  "我都打好「恭喜二位」了。退格退格",
  "给你算了一卦，命里缺个群友",
  "本次相亲到场两位，你，和负责相亲的我。别看我，我是工作人员",
  "月老说在牵了，我一看，在牵网线",
  "你抽到了隐藏款。嗯，对象隐藏了"
];

const happy_end = [
  "好耶，婚礼？启动！",
  "婚礼我主持，份子钱就免了吧，都是自己人",
  "你俩先别改群名片，我刚认全",
  "我宣布，以上聊天记录将成为呈堂证供",
  "证婚人写姚奕，别又写成姚弈了",
  "你俩百年好合。先说好，我这边的百年到今晚十二点",
  "我磕一口，应该没人发现吧",
  "谁说群里没对象的，我这不现给你摇了一个"
];

const divorce_messages = [
  "好，离了。冷静期过了，没扣次元币",
  "红线已解开，双方恢复群友关系。此次拆线免费",
  "我把婚姻图谱上那条线擦掉了，橡皮钱就不收了"
];

interface Config {
  /**
   * at 对象时成功的概率，取值范围 0-100
   *
   * 单位：百分比
   */
  atSuccessRate: number;
  /** 娶群友成功率 */
  successRate: number;
  /** 没有娶到对象时的提示语 */
  noWaifuMessages: string[];
  /** 成功娶到对象时的提示语 */
  happyEndMessages: string[];
  /** 离婚时的提示语 */
  divorceMessages: string[];
  /** 离婚 CD，单位：秒 */
  divorceCooldown: number;
  /** 离婚罚款，指数增长
   */
  divorceFine: number;
  /**
   * 免费娶对象的次数（同一时间持有的对象数量在这个数字以内不需要花钱）
   */
  marryFreeCount: number;
  /**
   * 超出免费次数后，娶对象的次元币基础消耗，指数增长
   */
  marryFineBase: number;
}

const Config: Schema<Config> = Schema.object({
  atSuccessRate: Schema.number().description("at 对象时成功的概率，取值范围 0-100\n百分比").default(40),
  successRate: Schema.number().description("娶群友成功率，取值范围 0-100\n百分比").default(90),
  noWaifuMessages: Schema.array(String).description("没有娶到对象时的提示语").default(no_waifu),
  happyEndMessages: Schema.array(String).description("成功娶到对象时的提示语").default(happy_end),
  divorceMessages: Schema.array(String).description("离婚时的提示语").default(divorce_messages),
  divorceCooldown: Schema.number().description("离婚 CD，单位：秒").default(3600),
  divorceFine: Schema.number().description("离婚罚款，指数增长").default(200),
  marryFreeCount: Schema.number().description("免费娶对象的次数").default(2),
  marryFineBase: Schema.number().description("超出免费次数后，娶对象的次元币基础消耗，指数增长").default(50)
});

export { Config };
