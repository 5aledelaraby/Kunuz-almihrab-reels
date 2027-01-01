# usage: run.sh stills | <slot>
set -ex
mkdir -p lab-out
if [ "$1" = stills ]; then FIT=1 node lab/stills.mjs; exit; fi
echo '{"reels":[]}' > /tmp/log.json
REELS_DATE=2027-01-02 node tools/reels-studio/publish-reel.mjs "$1" "out/$1" /tmp/log.json 2>&1 | tee "lab-out/$1.log"
v=out/$1/final.mp4; d=$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 $v)
for p in 0.15 0.5 0.85; do ffmpeg -v error -ss $(awk -v d=$d -v p=$p 'BEGIN{print d*p}') -i $v -frames:v 1 -q:v 2 -y lab-out/$1-$p.jpg; done
ls -l $v; if [ $(stat -c %s $v) -lt 45000000 ]; then cp $v lab-out/$1.mp4; fi
