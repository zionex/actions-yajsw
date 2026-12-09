import fs from 'fs-extra';
import fsPromise from 'fs/promises';
import * as path from 'path';
import * as core from '@actions/core';
import * as tc from '@actions/tool-cache';

type FileNameDict = {[key: string]: string};
type FileReplaceInfo = {[key: string]: {[key: string]: string}};

// Windows service script that waits until the service reaches the requested state and reports the result.
// The scripts shipped with yajsw only send the request and return, so the caller cannot tell whether it finished.
// {action} is the wrapper option (-t start, -p stop), {state} is the state to wait for.
// The wrapper output is shown so that a failed request (e.g. no administrator rights) explains itself.
// findstr is used because "find" may resolve to another program of the same name on PATH (e.g. Git).
const waitBat: string = `@echo off
setlocal
pushd %~dp0
call setenv.bat
call %wrapper_bat% {action} %conf_file%
popd

set name={name}
sc query "%name%" >nul 2>nul
if errorlevel 1 (
    echo Service %name% is not installed.
    exit /b 1
)

echo Waiting for service %name% to be {state} ...
set /a waited=0
:wait
sc query "%name%" | findstr /c:"{state}" >nul
if not errorlevel 1 goto done
if %waited% geq {limit} goto timeout
ping -n 2 127.0.0.1 >nul
set /a waited+=1
goto wait

:done
echo Service %name% is {state}. (%waited% s)
exit /b 0

:timeout
echo Service %name% is not {state} after {limit} seconds. Current state:
sc query "%name%"
exit /b 1
`;

const splitInput = (value: string, separator: RegExp): string[] =>
    value.split(separator).map((item: string): string => item.trim()).filter((item: string): boolean => item !== '');

(async (): Promise<void> => {
  try {
    const latestVersion: string = '13.10';

    let yajswFileName: string = `yajsw-stable-${latestVersion}`;
    let yajswUrl: string = `https://github.com/zionex/actions-yajsw/releases/download/v1/${yajswFileName}.zip`;

    const workingDir: string = process.cwd();
    let srcPath: string = path.join(workingDir, yajswFileName);

    const yajswVersion: string = core.getInput('yajsw-version');
    if (yajswVersion && yajswFileName !== `yajsw-stable-${yajswVersion}`) {
      yajswFileName = `yajsw-stable-${yajswVersion}`;
      yajswUrl = `https://sourceforge.net/projects/yajsw/files/yajsw/${yajswFileName}/${yajswFileName}.zip`;
      srcPath = path.join(workingDir, yajswFileName);
    }

    console.log('Downloading yajsw...');
    console.log(`    URL: ${yajswUrl}`);

    const yajswFile: string = await tc.downloadTool(yajswUrl);
    await tc.extractZip(
        yajswFile,
        srcPath
    );

    if (!yajswFileName.endsWith(latestVersion)) {
      srcPath = path.join(srcPath, yajswFileName);
    }

    console.log(`The download path of yajsw: ${srcPath}`);

    fs.readdirSync(srcPath).forEach(file => {
      console.log(`>> ${file}`);
    });

    let distPath: string = core.getInput('dist-path');
    if (!distPath) {
      distPath = path.join(workingDir, 'release/yajsw');
    }

    console.log(`Copy yajsw from "${srcPath}" to "${distPath}"...`);

    fs.copySync(path.join(srcPath, 'bat'), path.join(distPath, 'bin'), { overwrite: true });
    fs.copySync(path.join(srcPath, 'bin'), path.join(distPath, 'bin'), { overwrite: true });
    fs.copySync(path.join(srcPath, 'conf', 'wrapper.conf.default'), path.join(distPath, 'wrapper', 'conf', 'wrapper.conf'), { overwrite: true });
    fs.copySync(path.join(srcPath, 'lib'), path.join(distPath, 'wrapper', 'lib'), { overwrite: true });
    fs.copySync(path.join(srcPath, 'scripts'), path.join(distPath, 'wrapper', 'scripts'), { overwrite: true });
    fs.copySync(path.join(srcPath, 'templates'), path.join(distPath, 'wrapper', 'templates'), { overwrite: true });
    fs.copySync(path.join(srcPath, 'wrapper.jar'), path.join(distPath, 'wrapper', 'wrapper.jar'), { overwrite: true });
    fs.copySync(path.join(srcPath, 'wrapperApp.jar'), path.join(distPath, 'wrapper', 'wrapperApp.jar'), { overwrite: true });
    fs.copySync(path.join(srcPath, 'yajsw.policy.txt'), path.join(distPath, 'wrapper', 'yajsw.policy.txt'), { overwrite: true });

    const srcPathWrapperApp9: string = path.join(srcPath, 'wrapperApp9.jar');
    if (fs.existsSync(srcPathWrapperApp9)) {
      fs.copySync(srcPathWrapperApp9, path.join(distPath, 'wrapper', 'wrapperApp9.jar'), { overwrite: true });
    }

    console.log('Change the file name...');

    const renameFileDict: FileNameDict = {
      'installService.bat': 'install-service.bat',
      'installDaemon.sh': 'install-service.sh',
      'installDaemonNoPriv.sh': 'install-service-nopriv.sh',
      'runConsole.bat': 'run-console.bat',
      'runConsole.sh': 'run-console.sh',
      'startService.bat': 'start-service.bat',
      'startDaemon.sh': 'start-service.sh',
      'startDaemonNoPriv.sh': 'start-service-nopriv.sh',
      'stopService.bat': 'stop-service.bat',
      'stopDaemon.sh': 'stop-service.sh',
      'stopDaemonNoPriv.sh': 'stop-service-nopriv.sh',
      'uninstallService.bat': 'uninstall-service.bat',
      'uninstallDaemon.sh': 'uninstall-service.sh',
      'uninstallDaemonNoPriv.sh': 'uninstall-service-nopriv.sh',
      'wrapperW.bat': 'wrapperw.bat'
    };

    for (const key in renameFileDict) {
      // Renamed synchronously: later steps read and overwrite files by their new names.
      const fromPath: string = path.join(distPath, 'bin', key);
      if (fs.existsSync(fromPath)) {
        fs.renameSync(fromPath, path.join(distPath, 'bin', renameFileDict[key]));
      }
    }

    console.log('Delete unnecessary files...');

    const removeFilePaths: string[] = [
      'bin/demos',
      'bin/genConfig.bat',
      'bin/genConfig.sh',
      'bin/installDaemonD.sh',
      'bin/installDaemonNoPrivD.sh',
      'bin/keystore.bat',
      'bin/queryDaemon.sh',
      'bin/queryDaemonNoPriv.sh',
      'bin/queryService.bat',
      'bin/runConsoleW.bat',
      'bin/runHelloWorld.bat',
      'bin/runHelloWorld.sh',
      'bin/runServicesManagerClient.bat',
      'bin/runServicesManagerServer.bat',
      'bin/systemTrayIcon.bat',
      'bin/systemTrayIcon.sh',
      'bin/sytemTrayIconW.bat',
      'bin/uninstallDaemonD.sh'
    ];

    for (const removeFilePath of removeFilePaths) {
      const fullPath = path.join(distPath, removeFilePath);
      if (!fs.existsSync(fullPath)) {
        continue;
      }

      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        fs.rm(fullPath, { recursive: true, force: true }, err => {
          if (err) {
            throw err
          }
        })
      } else {
        fs.unlinkSync(fullPath);
      }
    }

    console.log('Modify the contents of the file...');

    const fileReplaceInfo: FileReplaceInfo = {
      'bin/install-service.sh': {
        'installDaemonNoPriv.sh': 'install-service-nopriv.sh'
      },
      'bin/start-service.sh': {
        'startDaemonNoPriv.sh': 'start-service-nopriv.sh'
      },
      'bin/stop-service.sh': {
        'stopDaemonNoPriv.sh': 'stop-service-nopriv.sh'
      },
      'bin/uninstall-service.sh': {
        'uninstallDaemonNoPriv.sh': 'uninstall-service-nopriv.sh'
      },
      'bin/setenv.bat': {
        'set wrapper_home=%~dp0/..': 'set wrapper_home=%~dp0/../wrapper',
        'set wrapper_bat="%wrapper_home%/bat/wrapper.bat"': 'set wrapper_bat="%wrapper_home%/../bin/wrapper.bat"',
        'set wrapperw_bat="%wrapper_home%/bat/wrapperW.bat"': 'set wrapperw_bat="%wrapper_home%/../bin/wrapperW.bat"',
        'wrapperW.bat': 'wrapperw.bat'
      },
      'bin/setenv.sh': {
        'wrapper_home=.*': 'wrapper_home=$(pwd)/wrapper'
      },
      'wrapper/conf/wrapper.conf': {
        '#wrapper.java.command=java': 'wrapper.java.command=java',
        'wrapper.working.dir=': 'wrapper.working.dir=${wrapper_home}/..',
        'wrapper.logfile=.*': 'wrapper.logfile=${wrapper_home}/log/wrapper_YYYYMMDD_ROLLNUM.log',
        '#wrapper.logfile.rollmode=DATE': 'wrapper.logfile.rollmode=DATE\nwrapper.logfile.maxdays=7',
        '#wrapper.console.visible=false': 'wrapper.console.visible=true',
        'wrapper.tray = true': 'wrapper.tray = false',
        'wrapper.on_exit.0=SHUTDOWN': 'wrapper.on_exit.0=RESTART',
        'wrapper.on_signal.9=SHUTDOWN': 'wrapper.on_signal.9=RESTART',
        'wrapper.filter.trigger.0=Exception': '#wrapper.filter.trigger.0=Exception',
        'wrapper.filter.script.0=.*': '#wrapper.filter.script.0=${wrapper_home}/scripts/trayMessage.gv',
        'wrapper.filter.script.0.args=Exception': '#wrapper.filter.script.0.args=Exception'
      }
    }

    for (const file in fileReplaceInfo) {
      const replaceInfo = fileReplaceInfo[file];
      for (const fromText in replaceInfo) {
        const toText = replaceInfo[fromText];

        const orgData: string = await fsPromise.readFile(path.join(distPath, file), 'utf-8');
        const newData: string = orgData.replace(new RegExp(fromText, "g"), toText);

        await fsPromise.writeFile(path.join(distPath, file), newData);
      }
    }

    console.log('Modify the yajsw config file...');

    let serviceName: string = core.getInput('service-name');
    if (!serviceName) {
      serviceName = 'yajsw-service';
    }

    let mainClass: string = core.getInput('java-app-main-class');
    let jarFile: string = core.getInput('java-app-jar-file');
    let vmOptions: string = core.getInput('java-vm-options');

    let maxMemory: string = core.getInput('java-max-memory');
    if (!maxMemory) {
      maxMemory = '8192';
    }

    const orgData: string = await fsPromise.readFile(path.join(distPath, 'wrapper/conf/wrapper.conf'), 'utf-8');

    let newData: string;
    newData = orgData.replace(/wrapper.console.title=yajsw/g, 'wrapper.console.title=' + serviceName);
    newData = newData.replace(/wrapper.ntservice.name=yajsw/g, 'wrapper.ntservice.name=' + serviceName);
    newData = newData.replace(/wrapper.ntservice.displayname=yajsw/g, 'wrapper.ntservice.displayname=' + serviceName);
    newData = newData.replace(/wrapper.ntservice.description=yajsw/g, 'wrapper.ntservice.description=' + serviceName);

    // When app-image is set, yajsw starts that executable instead of a Java application,
    // so the Java inputs (main class, jar, VM options, max memory) are not applied.
    const appImage: string = core.getInput('app-image');

    if (!appImage) {
      newData = newData.replace(/#wrapper.java.maxmemory=64/g, 'wrapper.java.maxmemory=' + maxMemory);
    }

    if (appImage) {
      const lines: string[] = [`wrapper.image=${appImage}`];

      // One argument per line, so that an argument may contain spaces.
      splitInput(core.getInput('app-parameters'), /\r?\n/).forEach((item: string, index: number): void => {
        lines.push(`wrapper.app.parameter.${index + 1}=${item}`);
      });
      splitInput(core.getInput('app-env'), /\r?\n/).forEach((item: string): void => {
        if (!/^[^=\s]+=/.test(item)) {
          throw new Error(`app-env: expected KEY=VALUE but got "${item}"`);
        }
        lines.push(`wrapper.app.env.${item}`);
      });
      lines.push(...splitInput(core.getInput('wrapper-properties'), /\r?\n/));

      // The values contain "$", so they are passed through a function to keep them literal.
      newData = newData.replace(/wrapper.java.app.mainclass=/g, '#wrapper.java.app.mainclass=');
      newData = newData.replace(/#wrapper.image=/g, () => lines.join('\n'));
    } else if (mainClass) {
      newData = newData.replace(/wrapper.java.app.mainclass=/g, 'wrapper.java.app.mainclass=' + mainClass);
      newData = newData.replace(/#wrapper.java.classpath.1=/g, 'wrapper.java.classpath.1=${wrapper_home}/../lib/*.jar');
      newData = newData.replace(/# wrapper.java.library.path.1=..\/lib/g, 'wrapper.java.library.path.1=${wrapper_home}/../lib');
    } else if (jarFile) {
      newData = newData.replace(/wrapper.java.app.mainclass=/g, '#wrapper.java.app.mainclass=');
      newData = newData.replace(/#wrapper.java.app.jar=/g, 'wrapper.java.app.jar=${wrapper_home}/../' + jarFile);
    }

    if (vmOptions && !appImage) {
      const params: string[] = [];

      vmOptions.split(' ').forEach((item: string, index: number): void => {
        params.push(`wrapper.java.additional.${index}=${item}`);
      });

      newData = newData.replace(/#wrapper.java.additional.1=/g, params.join('\n'));
    }

    await fsPromise.writeFile(path.join(distPath, 'wrapper/conf/wrapper.conf'), newData);

    // getBooleanInput rejects anything but a YAML boolean, so a typo fails the step instead of being ignored.
    if (core.getInput('wait-service-scripts') && core.getBooleanInput('wait-service-scripts')) {
      console.log('Write the service scripts that wait for the service state...');

      const waitScripts: string[][] = [
        ['start-service.bat', '-t', 'RUNNING'],
        ['stop-service.bat', '-p', 'STOPPED']
      ];

      for (const [file, action, state] of waitScripts) {
        const text: string = waitBat
            .replace(/\{action\}/g, () => action)
            .replace(/\{state\}/g, () => state)
            .replace(/\{name\}/g, () => serviceName)
            .replace(/\{limit\}/g, () => '90');

        await fsPromise.writeFile(path.join(distPath, 'bin', file), text.split('\n').join('\r\n'));
      }
    }
  } catch (err: any) {
    core.setFailed(err.message);
  }
})();
