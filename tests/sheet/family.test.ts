import { describe, expect, test } from "vitest";
import { familyKey, versionLabel } from "@/lib/sheet/family";
import { normalizeName } from "@/lib/sheet/normalize";

const fk = (name: string) => familyKey(normalizeName(name));

describe("familyKey", () => {
  test("Switch 2 Editions and DLC bundles join their base game", () => {
    expect(fk("Kirby and the Forgotten Land – Nintendo Switch 2 Edition + Star-Crossed World")).toBe(fk("Kirby and the Forgotten Land"));
    expect(fk("Sonic Racing: Crossworlds Switch 2 Edition")).toBe(fk("Sonic Racing: CrossWorlds"));
    expect(fk("Trails in the Sky 2nd Chapter Nintendo Switch 2 Edition")).toBe(fk("Trails in the Sky 2nd Chapter"));
    expect(fk("Pokemon Legends Z-A - Nintendo Switch  2 Edition + Mega Dimensions")).toBe(fk("Pokémon Legends: Z-A"));
    expect(fk("Xenoblade Chronicles X: Definitive Edition - Nintendo Switch 2 Edition")).toBe(fk("Xenoblade Chronicles X : Definitive Edition"));
    expect(fk("Minishoot' Adventures - Nintendo Switch 2 Edition")).toBe(fk("Minishoot Adventures"));
  });

  test("hand-kept aliases", () => {
    expect(fk("Dave the Diver: Complete Edition - Nintendo Switch 2 Edition")).toBe(fk("Dave the Diver Anniversary Edition"));
    expect(fk("Rune Factory: Guardians of Azuma - Nintendo Switch 2 Edition")).toBe(fk("Rune Factory : Guardians of Azuma (Earth Dancer Edition)"));
  });

  test('keeps "+" titles apart', () => {
    expect(fk("The Binding of Isaac: Repentance+")).not.toBe(fk("The Binding of Isaac: Repentance"));
    expect(fk("Advance Wars 1+2: Reboot Camp")).toBe("advance wars 1+2 reboot camp");
    expect(fk("Rune Factory 3 (Special Edition)")).not.toBe(fk("Rune Factory 3 (Golden Memories Edition)"));
    expect(fk("Hades")).not.toBe(fk("Hades II"));
  });
});

describe("versionLabel", () => {
  test("names each version", () => {
    expect(versionLabel("switch1", "Kirby and the Forgotten Land")).toBe("Nintendo Switch");
    expect(versionLabel("switch2", "Kirby and the Forgotten Land – Nintendo Switch 2 Edition + Star-Crossed World")).toBe(
      "Nintendo Switch 2 Edition + Star-Crossed World",
    );
    expect(versionLabel("switch2", "Pokemon Legends Z-A - Nintendo Switch  2 Edition")).toBe("Nintendo Switch 2 Edition");
    expect(versionLabel("switch2", "Sonic Racing: Crossworlds Switch 2 Edition")).toBe("Nintendo Switch 2 Edition");
    expect(versionLabel("switch2", "Mario Kart World")).toBe("Nintendo Switch 2");
  });
});
