<?php
// Makes the same start command as Unraid does, with Unraid's own code (fn.php).
// php run.php <template> <image> <extra template lines> <collection folder>
function _var(&$a, $k, $d = "") { return $a[$k] ?? $d; }
$subnet = ["bridge" => ""]; $driver = ["bridge" => "bridge"]; $docroot = "";
$var = ["timeZone" => "Europe/Copenhagen", "NAME" => "Test"];
require "fn.php";
[, $file, $image, $extra, $folder] = $argv;
$xml = file_get_contents($file);
$xml = str_replace(["ghcr.io/gettic/deckbeard:latest", "ghcr.io/gettic/deckbeard:beta"], $image, $xml);
$xml = str_replace(">/mnt/user/appdata/deckbeard/data<", ">$folder<", $xml);
$xml = str_replace("</Container>", "$extra</Container>", $xml);
file_put_contents("t.xml", $xml);
$cmd = xmlToCommand("t.xml")[0];
if (str_contains($extra, "<TailscaleEnabled>true")) {
  $c = json_decode(shell_exec("docker image inspect " . escapeshellarg($image)), true)[0]["Config"];
  $env = docker_env_option("ORG_ENTRYPOINT", $c["Entrypoint"] ?? []) . docker_env_option("ORG_CMD", $c["Cmd"] ?? []);
  $cmd = str_replace("-l net.unraid.docker.managed=dockerman", $env . "-l net.unraid.docker.managed=dockerman", $cmd);
}
echo "docker run -d " . preg_replace("#^.*?/docker create #", "", $cmd);
