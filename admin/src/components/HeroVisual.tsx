import { CabinetMock } from './product/CabinetMock';
import { BrowserFrame, PhoneFrame } from './product/frames';
import { NewOrdersScreen } from './product/screens';

/**
 * Bosh sahifaning yuqorisidagi ko'rinish: kompyuterdagi biznes kabineti
 * va uning oldida — xodimning telefonidagi ilova.
 *
 * Bitta rasmda tizimning ikki tomoni: xodimlar ishni telefonda yuritadi,
 * egasi raqamlarni kompyuterdan (yoki o'z telefonidan) kuzatadi.
 */
export function HeroVisual() {
  return (
    <div className="hero-visual">
      <div className="hero-visual__browser">
        <BrowserFrame
          url="cscrm.uz/kabinet"
          label="Biznes kabineti kompyuterda: sof tushum, tushum, chiqim, ishbayi va qarzdorlik bir sahifada"
        >
          <CabinetMock />
        </BrowserFrame>
      </div>
      <div className="hero-visual__phone">
        <PhoneFrame label="Ilova telefonda: bugungi yangi buyurtmalar ro'yxati">
          <NewOrdersScreen />
        </PhoneFrame>
      </div>
    </div>
  );
}
