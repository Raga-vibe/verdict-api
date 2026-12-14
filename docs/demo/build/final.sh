set -e
ffmpeg -v error -y -f concat -safe 0 -i list.txt -c copy nosubs.mp4
ffmpeg -v error -y -i nosubs.mp4 -f lavfi -i anullsrc=r=48000:cl=stereo -vf "ass=captions.ass:fontsdir=/home/sandbox/.fonts" -map 0:v -map 1:a -c:v libx264 -preset medium -crf 21 -profile:v high -level 4.1 -pix_fmt yuv420p -c:a aac -b:a 96k -shortest -movflags +faststart verdict-guard-demo.mp4
echo DONE
