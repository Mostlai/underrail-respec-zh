// GPL-3.0-or-later; mirrors Chromdioxyde/factions.py's game-derived decision rules.
export type Variable = (name: string) => boolean | number | undefined;
export type Relation = (from: string, to: string) => number | undefined;
export const FACELESS_FLAGS = [
  ["quest_fo_facelessRecon_finished", "完成铸造厂无面者侦察"],
  ["npc_rcmindreader_removed", "铁路岔口读心者安全离开"],
  ["npc_rcmindreader_dead", "铁路岔口读心者死亡"],
  ["npc_cc16_faceless_released", "释放核心城受伤无面者"],
  ["npc_cc16_faceless_killed", "杀死核心城受伤无面者"],
  ["npc_cc_injuredFaceless_attacked", "攻击核心城受伤无面者"],
  ["loc_dc_flo_mindreading_passedHighTC", "通过高精神控制读心检定"],
] as const;
export const KILL_COUNTERS = [
  ["global_facelessKilled", "无面者击杀数"],
  ["loc_rcshop_deadfaceless", "商店无面者击杀数"],
  ["faction_xpbl_pirates_totalPiratesKilled", "海盗击杀数"],
  ["faction_protectorate_coreCity_jetSkiersKilled", "保护国摩托艇巡逻队击杀数"],
  ["faction_xphw_exoBase_exosoldiers_killed", "重型任务外骨骼士兵击杀数"],
] as const;
export function facelessVerdict(
  variable: Variable,
  relation: Relation,
  difficulty = 1,
) {
  const flag = (n: string) => !!variable(n),
    passed = flag("loc_dc_flo_mindreading_passedHighTC"),
    kills =
      Number(variable("global_facelessKilled") ?? 0) +
      Number(variable("loc_rcshop_deadfaceless") ?? 0),
    steps: string[] = [];
  let score = 0;
  const add = (
    condition: boolean,
    text: string,
    value: number,
    set = false,
  ) => {
    if (condition) {
      score = set ? value : score + value;
      steps.push(`${set ? "=" : value >= 0 ? "+" : ""}${value} ${text}`);
    }
  };
  const hostile = relation("player", "faceless_fo") === 0,
    released = flag("npc_cc16_faceless_released"),
    attacked = flag("npc_cc_injuredFaceless_attacked"),
    killed = flag("npc_cc16_faceless_killed");
  add(
    !hostile && flag("quest_fo_facelessRecon_finished"),
    "完成铸造厂侦察且不敌对",
    1,
  );
  add(flag("npc_rcmindreader_removed"), "铁路岔口读心者安全离开", 1);
  add(released && !killed && !attacked, "受伤无面者无伤获释", 1);
  add(flag("npc_rcmindreader_dead") && !passed, "读心者死亡", -1);
  add(released && attacked && !passed, "攻击受伤无面者", -5, true);
  add(killed && !passed, "杀死受伤无面者", -5, true);
  add(hostile && !passed, "敌对铸造厂无面者", -5, true);
  if (!passed) {
    const per =
      difficulty >= 3 ? 2 : difficulty >= 2 ? 3 : difficulty === 0 ? 6 : 4;
    if (kills > 10) add(true, "击杀超过 10", -5, true);
    else
      add(kills > per, "击杀扣分", kills ? -Math.floor((kills - 1) / per) : 0);
  }
  const spy =
    flag("quest_dc_tch_ReconStarted") &&
    !passed &&
    relation("tchortists_deepCaverns", "player") !== 0;
  return {
    score,
    kills,
    steps,
    spy,
    outcome:
      score >= 3 ? "同盟" : score >= 1 ? "友好" : score === 0 ? "中立" : "敌对",
  };
}
export function checkpointChanges(state: "open" | "allowed" | "forbidden") {
  return {
    faction_faceless_allowPassCaves: state === "allowed",
    faction_faceless_forbiddenPassCaves: state === "forbidden",
    dc_checkpointGuard_met: state !== "open",
  };
}
export function skipMindreadingChanges(
  variable: Variable,
  relation: Relation,
  difficulty = 1,
) {
  const result = facelessVerdict(variable, relation, difficulty);
  return {
    loc_dc_flo_attitudeCalculation: result.score,
    loc_dc_flo_attitudeCalculationKilled: result.kills,
    loc_dc_flo_mindreading: true,
    loc_dc_flo_endMindreading: true,
    npc_dc_flCommander_met: true,
    faction_faceless_allowPassBase: true,
    dc_flo_entrance_met: true,
  };
}
