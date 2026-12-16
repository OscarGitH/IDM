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

bool ss_obstacleProche(int ss_seuil);

bool ss_obstacleProche(int ss_seuil) {
    int ss_dist = DISTANCE_SIMULEE_CM;
    return ((ss_dist) < (ss_seuil));
}

// entry : exécuté une seule fois (loop() est rappelée à l'infini par l'Arduino)
void setup() {
    TCCR1B = TCCR1B & 0xf8 | 0x01;
    TCCR2B = TCCR2B & 0xf8 | 0x01;
    Omni.PIDEnable(0.31, 0.01, 0, 10);

    debutProgramme = millis();
    speedMMPS = (200);
    long ss_debut = ((long) (millis() - debutProgramme));
    int ss_tours = 0;
    while (((((((long) (millis() - debutProgramme))) - (ss_debut))) < (30000L))) {
        if (ss_obstacleProche(20)) {
            {
                const double _angle0 = ((90) * PI / 180.0);
                const double _arc1 = fabs(_angle0) * sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0) * CALIBRATION_ROTATION;
                if (_angle0 > 0) {
                    mouvement(&Omni4WD::setCarRotateRight, _arc1);
                } else {
                    mouvement(&Omni4WD::setCarRotateLeft, _arc1);
                }
            }
            ss_tours = ((ss_tours) + (1));
        } else {
            {
                const double _distance2 = (10.0 * (10));
                if (_distance2 > 0) {
                    mouvement(&Omni4WD::setCarAdvance, _distance2 * CALIBRATION_DISTANCE);
                } else {
                    mouvement(&Omni4WD::setCarBackoff, -_distance2 * CALIBRATION_DISTANCE);
                }
            }
        }
    }
    // fin, comme demoActions : setCarStop() puis delayMS pour que le PID arrête les roues
    Omni.setCarStop();
    Omni.delayMS(ARRET_FIN_MS);
}

void loop() {
    // rien : le programme est terminé
}
