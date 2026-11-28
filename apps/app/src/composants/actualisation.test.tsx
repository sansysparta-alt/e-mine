import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ActualisationPeriodique,
  actualiser,
  EVENEMENT_ACTUALISATION,
  saisieEnCours,
  useActualisation,
} from "./actualisation";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

function Ecouteur({ surActualisation }: { surActualisation: () => void }) {
  useActualisation(surActualisation);
  return null;
}

describe("mise à jour sans recharger (lot 6-bis, R1)", () => {
  beforeEach(() => {
    refresh.mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("une action relit la page et prévient le gabarit (menu, cloche)", () => {
    const ecoute = vi.fn();
    render(<Ecouteur surActualisation={ecoute} />);
    act(() => actualiser({ refresh }));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(ecoute).toHaveBeenCalledTimes(1);
  });

  it("relit toutes les 30 s pour voir les actions des autres profils", () => {
    const ecoute = vi.fn();
    window.addEventListener(EVENEMENT_ACTUALISATION, ecoute);
    render(<ActualisationPeriodique />);
    act(() => vi.advanceTimersByTime(29_000));
    expect(refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(ecoute).toHaveBeenCalledTimes(1);
    window.removeEventListener(EVENEMENT_ACTUALISATION, ecoute);
  });

  it("ne relit pas la page pendant une saisie", () => {
    document.body.innerHTML = '<input id="champ" type="text" />';
    (document.getElementById("champ") as HTMLInputElement).focus();
    expect(saisieEnCours()).toBe(true);
    render(<ActualisationPeriodique />);
    act(() => vi.advanceTimersByTime(30_000));
    expect(refresh).not.toHaveBeenCalled();
  });
});
