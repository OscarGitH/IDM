#include <math.h>
#include <PinChangeInt.h>
#include <PinChangeIntConfig.h>
#include <EEPROM.h>
#define _NAMIKI_MOTOR
#include <fuzzy_table.h>
#include <PID_Beta6.h>
#include <MotorWheel.h>
#include <Omni4WD.h>

irqISR(irq1, isr1);
MotorWheel wheel1(3, 2, 4, 5, &irq1);
irqISR(irq2, isr2);
MotorWheel wheel2(11, 12, 14, 15, &irq2);
irqISR(irq3, isr3);
MotorWheel wheel3(9, 8, 16, 17, &irq3);
irqISR(irq4, isr4);
MotorWheel wheel4(10, 7, 18, 19, &irq4);

Omni4WD Omni(&wheel1, &wheel2, &wheel3, &wheel4);

long speedMMPS = 30;          // setSpeed
unsigned long debutProgramme = 0; // getTimestamp() compte depuis le début de entry

// Calibration mesurée sur le robot : facteurs appliqués aux durées des mouvements.
// Pour réajuster : nouvelle valeur = ancienne × voulu / mesuré (voir docs/PART_3_COMPILATEUR.md).
const double CALIBRATION_ROTATION = 0.375;  // Clock 90 tournait de ~240°
const double CALIBRATION_DISTANCE = 2.0;    // Forward 30 cm parcourait ~15 cm
const double CALIBRATION_LATERAL = 2.0;     // Left / Right : non mesuré
const long DISTANCE_SIMULEE_CM = 5;

// Omni.delayMS appelle PIDRegulate() ; découper les attentes, car son argument est un int 16 bits.
void attendre(unsigned long ms) {
    while (ms > 60000UL) {
        Omni.delayMS(60000U);
        ms -= 60000UL;
    }
    Omni.delayMS(static_cast<unsigned int>(ms));
}

// entry : exécuté une seule fois (loop() est rappelée à l'infini par l'Arduino)
void setup() {
    TCCR1B = TCCR1B & 0xf8 | 0x01;
    TCCR2B = TCCR2B & 0xf8 | 0x01;
    Omni.PIDEnable(0.31, 0.01, 0, 10);

    debutProgramme = millis();
    long ss_a = 7L;
    long ss_b = (-(3L));
    long ss_c = (((((+(ss_a))) * (((ss_b) + (2L))))) % (4L));
    double ss_d = ((ss_a) / (2.0));
    bool ss_fini = false;
    String ss_nom = "SixSeven";
    if (((((((ss_a) > (0L))) && (((ss_b) < (0L))))) || ((((!(ss_fini))) != (true))))) {
        {
            const double _distance0 = (10.0 * (ss_a));
            if (_distance0 != 0 && speedMMPS > 0) {
                if (_distance0 > 0) {
                    Omni.setCarAdvance(static_cast<int>(speedMMPS));
                } else {
                    Omni.setCarBackoff(static_cast<int>(speedMMPS));
                }
                attendre(static_cast<unsigned long>(fabs(_distance0) * 1000.0 / speedMMPS * CALIBRATION_DISTANCE));
            }
            Omni.setCarStop();
        }
    } else {
        {
            const double _distance1 = (10.0 * (1L));
            if (_distance1 != 0 && speedMMPS > 0) {
                if (_distance1 > 0) {
                    Omni.setCarBackoff(static_cast<int>(speedMMPS));
                } else {
                    Omni.setCarAdvance(static_cast<int>(speedMMPS));
                }
                attendre(static_cast<unsigned long>(fabs(_distance1) * 1000.0 / speedMMPS * CALIBRATION_DISTANCE));
            }
            Omni.setCarStop();
        }
    }
    if (((ss_a) == (7L))) {
        if (((((ss_b) != (0L))) && (((ss_c) >= (0L))))) {
            {
                const double _angle2 = ((45L) * PI / 180.0);
                if (_angle2 != 0 && speedMMPS > 0) {
                    if (_angle2 > 0) {
                        Omni.setCarRotateRight(static_cast<int>(speedMMPS));
                    } else {
                        Omni.setCarRotateLeft(static_cast<int>(speedMMPS));
                    }
                    const double rotationRadius = sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0);
                    attendre(static_cast<unsigned long>(fabs(_angle2) * rotationRadius * 1000.0 / speedMMPS * CALIBRATION_ROTATION));
                }
                Omni.setCarStop();
            }
        } else {
            if (((ss_d) <= (3.5))) {
                {
                    const double _angle3 = (((-(45L))) * PI / 180.0);
                    if (_angle3 != 0 && speedMMPS > 0) {
                        if (_angle3 > 0) {
                            Omni.setCarRotateRight(static_cast<int>(speedMMPS));
                        } else {
                            Omni.setCarRotateLeft(static_cast<int>(speedMMPS));
                        }
                        const double rotationRadius = sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0);
                        attendre(static_cast<unsigned long>(fabs(_angle3) * rotationRadius * 1000.0 / speedMMPS * CALIBRATION_ROTATION));
                    }
                    Omni.setCarStop();
                }
            }
        }
    }
    if (((ss_nom) == ("SixSeven"))) {
        ss_fini = true;
    }
    while ((!(ss_fini))) {
        ss_fini = true;
    }
    Omni.setCarStop();
}

void loop() {
    // rien : le programme est terminé
}
