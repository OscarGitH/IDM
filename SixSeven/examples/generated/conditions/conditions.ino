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
const double CALIBRATION_ROTATION = 0.275;   // réglé sur le robot (0,35 et 0,31 tournaient trop)
const double CALIBRATION_DISTANCE = 0.5;    // Forward / Backward
const long DISTANCE_SIMULEE_CM = 5;

// Enchaînement des mouvements de l'exemple du sujet (Omni.demoActions) : rampes de montée et de descente.
const unsigned int RAMPE_MS = 500;
const unsigned int ARRET_FIN_MS = 1500;

// Omni.delayMS appelle PIDRegulate() ; découper les attentes, car son argument est un int 16 bits.
void attendre(unsigned long ms) {
    while (ms > 60000UL) {
        Omni.delayMS(60000U);
        ms -= 60000UL;
    }
    Omni.delayMS(static_cast<unsigned int>(ms));
}

// Un mouvement comme dans Omni.demoActions() (exemple du sujet) : action(0), montée en vitesse sur RAMPE_MS,
// vitesse constante, ralentissement sur RAMPE_MS. Chaque rampe parcourt vitesse × RAMPE_MS / 2 :
// distance = vitesse × (palier + RAMPE_MS). Trop court pour atteindre la vitesse : vitesse réduite, sans palier.
// mm : distance à parcourir par le robot (pour une rotation : longueur de l'arc décrit par les roues).
void mouvement(int (Omni4WD::*action)(int), double mm) {
    if (mm <= 0 || speedMMPS <= 0) {
        return;
    }
    double vitesse = speedMMPS;
    double palierMs = mm * 1000.0 / vitesse - RAMPE_MS;
    if (palierMs < 0) {
        vitesse = mm * 1000.0 / RAMPE_MS;
        palierMs = 0;
    }
    (Omni.*action)(0);
    Omni.setCarSpeedMMPS(static_cast<int>(vitesse), RAMPE_MS);
    attendre(static_cast<unsigned long>(palierMs));
    Omni.setCarSlow2Stop(RAMPE_MS);
}

// entry : exécuté une seule fois (loop() est rappelée à l'infini par l'Arduino)
void setup() {
    TCCR1B = TCCR1B & 0xf8 | 0x01;
    TCCR2B = TCCR2B & 0xf8 | 0x01;
    Omni.PIDEnable(0.31, 0.01, 0, 10);

    debutProgramme = millis();
    int ss_a = 7;
    int ss_b = (-(3));
    long ss_c = (((((+(ss_a))) * (((ss_b) + (2))))) % (4));
    double ss_d = ((ss_a) / (2.0));
    bool ss_fini = false;
    String ss_nom = "SixSeven";
    if (((((((ss_a) > (0))) && (((ss_b) < (0))))) || ((((!(ss_fini))) != (true))))) {
        {
            const double _distance0 = (10.0 * (ss_a));
            if (_distance0 > 0) {
                mouvement(&Omni4WD::setCarAdvance, _distance0 * CALIBRATION_DISTANCE);
            } else {
                mouvement(&Omni4WD::setCarBackoff, -_distance0 * CALIBRATION_DISTANCE);
            }
        }
    } else {
        {
            const double _distance1 = (10.0 * (1));
            if (_distance1 > 0) {
                mouvement(&Omni4WD::setCarBackoff, _distance1 * CALIBRATION_DISTANCE);
            } else {
                mouvement(&Omni4WD::setCarAdvance, -_distance1 * CALIBRATION_DISTANCE);
            }
        }
    }
    if (((ss_a) == (7))) {
        if (((((ss_b) != (0))) && (((ss_c) >= (0))))) {
            {
                const double _angle2 = ((45) * PI / 180.0);
                const double _arc3 = fabs(_angle2) * sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0) * CALIBRATION_ROTATION;
                if (_angle2 > 0) {
                    mouvement(&Omni4WD::setCarRotateRight, _arc3);
                } else {
                    mouvement(&Omni4WD::setCarRotateLeft, _arc3);
                }
            }
        } else {
            if (((ss_d) <= (3.5))) {
                {
                    const double _angle4 = (((-(45))) * PI / 180.0);
                    const double _arc5 = fabs(_angle4) * sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0) * CALIBRATION_ROTATION;
                    if (_angle4 > 0) {
                        mouvement(&Omni4WD::setCarRotateRight, _arc5);
                    } else {
                        mouvement(&Omni4WD::setCarRotateLeft, _arc5);
                    }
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
    // fin, comme demoActions : setCarStop() puis delayMS pour que le PID arrête les roues
    Omni.setCarStop();
    Omni.delayMS(ARRET_FIN_MS);
}

void loop() {
    // rien : le programme est terminé
}
