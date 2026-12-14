import type { Program } from '../language/generated/ast.js';
import chalk from 'chalk';
import { Command } from 'commander';
import { SixSevenLanguageMetaData } from '../language/generated/module.js';
import { createSixSevenServices } from '../language/six-seven-module.js';
import { extractAstNode } from './cli-util.js';
import { compileToArduino } from '../semantics/compiler.js';
import { ErreurExecution, interpreter } from '../semantics/interpreter.js';
import { creerScene, SCENES } from '../web/simulator/scene.js';
import { NodeFileSystem } from 'langium/node';
import * as url from 'node:url';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
const __dirname = url.fileURLToPath(new URL('.', import.meta.url));

const packagePath = path.resolve(__dirname, '..', '..', 'package.json');
const packageContent = await fs.readFile(packagePath, 'utf-8');

export async function parseAndValidate(fileName: string): Promise<Program> {
    const services = createSixSevenServices(NodeFileSystem).SixSeven;
    return extractAstNode<Program>(fileName, services);
}

export async function parseAndValidateAction(fileName: string): Promise<void> {
    await parseAndValidate(fileName);
    console.log(chalk.green(`File parsed and validated successfully: ${fileName}`));
}

export const generateAction = async (fileName: string, opts: GenerateOptions): Promise<void> => {
    const model = await parseAndValidate(fileName);
    const generatedCode = compileToArduino(model);
    const sourcePath = path.resolve(fileName);
    const destination = opts.destination
        ? path.resolve(opts.destination)
        : path.join(path.dirname(sourcePath), 'generated');
    const outputPath = path.join(destination, `${path.basename(sourcePath, path.extname(sourcePath))}.ino`);

    await fs.mkdir(destination, { recursive: true });
    await fs.writeFile(outputPath, generatedCode, 'utf-8');
    console.log(chalk.green(`Arduino code generated successfully: ${outputPath}`));
};

/** Exécute le programme sur le simulateur, sans navigateur, et affiche l'état final du robot. */
export const interpretAction = async (fileName: string, opts: InterpretOptions): Promise<void> => {
    const services = createSixSevenServices(NodeFileSystem).SixSeven;
    const model = await extractAstNode<Program>(fileName, services);
    try {
        const scene = interpreter(model, creerScene(opts.scene));
        const robot = scene.robot;
        const degres = ((robot.rad * 180 / Math.PI) % 360 + 360) % 360;   // ramené dans [0, 360[ pour l'affichage
        console.log(chalk.green(`Exécution terminée : ${fileName}`));
        console.log(`  position finale : x = ${robot.pos.x.toFixed(1)} mm, y = ${robot.pos.y.toFixed(1)} mm`);
        console.log(`  orientation     : ${degres.toFixed(1)}° (0° = vers la droite de l'écran, sens horaire)`);
        console.log(`  vitesse         : ${robot.speed} mm/s`);
        console.log(`  temps simulé    : ${(scene.time / 1000).toFixed(2)} s`);
        console.log(`  timestamps      : ${scene.timestamps.length}`);
        if (opts.timestamps) {
            for (const t of scene.timestamps) {
                console.log(`    ${(t.time / 1000).toFixed(2).padStart(8)} s   x = ${t.pos.x.toFixed(1).padStart(7)}   y = ${t.pos.y.toFixed(1).padStart(7)}   ${(t.rad * 180 / Math.PI).toFixed(1)}°`);
            }
        }
    } catch (erreur) {
        if (!(erreur instanceof ErreurExecution)) throw erreur;
        console.error(chalk.red(`Erreur d'exécution, ${erreur.message}`));
        process.exit(1);
    }
};

export type InterpretOptions = {
    timestamps?: boolean;
    scene?: string;
}

export type GenerateOptions = {
    destination?: string;
}

export default function(): void {
    const program = new Command();

    program.version(JSON.parse(packageContent).version);

    const fileExtensions = SixSevenLanguageMetaData.fileExtensions.join(', ');
    program
        .command('parseAndValidate')
        .argument('<file>', `source file (possible file extensions: ${fileExtensions})`)
        .description('parses and validates a SixSeven source file')
        .action(parseAndValidateAction);

    program
        .command('compile')
        .alias('generate')
        .argument('<file>', `source file (possible file extensions: ${fileExtensions})`)
        .option('-d, --destination <dir>', 'destination directory of generating')
        .description('compiles a SixSeven source file to Arduino code')
        .action(generateAction);

    program
        .command('interpret')
        .argument('<file>', `source file (possible file extensions: ${fileExtensions})`)
        .option('-t, --timestamps', 'affiche tous les timestamps')
        .option('-s, --scene <nom>', `scène de départ : ${Object.keys(SCENES).join(', ')}`, 'vide')
        .description('exécute le programme sur le simulateur et affiche l\'état final du robot')
        .action(interpretAction);

    void program.parseAsync(process.argv).catch((error: unknown) => {
        console.error(chalk.red(error instanceof Error ? error.message : String(error)));
        process.exitCode = 1;
    });
}
