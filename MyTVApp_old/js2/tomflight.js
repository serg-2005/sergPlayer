var tomflight_init=false;
function tomflight(){
	tscreen="game";
	console.log("start tomflight");
	if(!tomflight_init){				
		var div   = document.createElement('div');
		div.id="game";
		div.style.top="0px";
		div.style.left="0px";
		div.style.width="1280px";
		div.style.height="720px";
		div.style.overflow="hidden";
		div.style.display="none";
		div.style.padding="0px";
		div.style.backgroundColor="black";
		div.style.position="absolute";
		div.style.zIndex="0";
		div.onclick=tomflight_click;
		$_("main").appendChild(div);
		tomflight_init=true;
	}
	$_("game").style.display="block";
	$_("game").style.zIndex="1";
	
	$_inner("game","<div style='padding:0px 20px;height:30px;width:1240px;'><div id='gfps' style='position:absolute;left:200px;'></div><div id='gallrel' style='position:absolute;left:450px;'></div><div id='gtop' style='float:left;'></div><div id='gfirst' style='float:right;'></div></div>" +
			"<div id='gmain' style='height:690px;width:1280px;'></div>" +
			"<div id='gbottom'></div>");
	tomflight_start();
}
var tomflight_f=false,tomflight_i,tomflight_fi,tomflight_c,t_x=0,t_c=0,t_t=0,t_arr=[],t_xnum=0,t_rec=0,t_fps=0,fps=0,t_glrek="";
var glevel=1,gwidth=16000,ltx=0,mv=0;
function tomflight_start(){
	t_x=0;
	t_c=250;
	t_xnum=0;
	t_t=0;
	t_fps=0;
	fps=0;
	ltx=0;
	mv=0;
	glevel=1;
	var s=Main.readFile("rt");
	if(s>0) t_rec=s;
	else t_rec=0;
	t_arr=[],tomflight_f=false;
	clearInterval(tomflight_i);
	clearInterval(tomflight_fi);
	if(t_glrek!=""){
		var s=t_glrek.split("<br>");
		$_inner("gallrel",s[1]+":"+s[0].split(":")[1]);
	}
	else{
		uHelper.create("directnoheader").hid().getI("http://185.158.114.122/obovse.ru/smarttv/api.php?do=tomflight&fps=0&n=0").parse=function(s){
			t_glrek=gV(s);
			s=t_glrek.split("<br>");
			$_inner("gallrel","WEEK "+s[2]+" "+s[1]+":"+s[0].split(":")[1]);
		};
	}
	$_inner("gfirst","Рекорд: "+t_rec);
	$_inner("gmain","<div id='gtowers' style=\"position:absolute;top:30px;left:"+t_x+"px;height:100%;width:"+gwidth+"px;background:url(http://staticdata.appfxml.com/staticfiles/fimg/tomflight/tomflight_fon.jpg);\"></div>" +
			"<div id='gcat' style='position:absolute;top:"+t_c+"px;left:150px;height:48px;width:64px;background-color:gray;background:url(http://staticdata.appfxml.com/staticfiles/fimg/tomflight/tom.png);'></div>");
	tomflight_tower(t_x);
	tomflight_i=setInterval("tomflight_render();",40);
	tomflight_fi=setInterval(function(){
		if(tomflight_f) {clearInterval(tomflight_fi);return;}
		fps=(t_fps/2).toFixed(1);
		mv=-1*((t_x-ltx)/2).toFixed(1);
		t_fps=0;
		ltx=t_x;
		$_inner("gfps","FPS: "+fps);//+" V="+mv
	},2000);
}

function tomflight_render(){
	if(tomflight_f||handler=="vk") return;
	var ind=1;
	if(fps>2&&t_x<-150&&mv>15){		
		if(fps>2) ind=24/fps;
		else ind=24/3;
		//ind=168/mv;
	}
	ind=ind+((glevel-1)/10)*ind;
	t_x-=Math.ceil(7*ind);
	t_t++;
	t_fps++;
	t_c+=Math.ceil(1+(t_t/3.5))*ind;
	//if(t_t*ind>30) t_c+=(t_t/4)*ind;
	if(t_x*-1>gwidth) {
		tomflight_tower();
		glevel++;
		t_x=0;
		Main.popUp("Уровень: "+glevel);
	}
	$_("gcat").style.top=t_c+"px";
	$_("gtowers").style.left=t_x+"px";
	tomflight_isset();
}
function tomflight_down(){
	if(tomflight_f) return;
	t_c+=75;
	$_("gcat").style.backgroundPosition="0px 48px";
	$_("gcat").style.top=t_c+"px";
	setTimeout('$_("gcat").style.backgroundPosition="0px 0px";',120);
	tomflight_isset();
}
function tomflight_click(m,k,n){
	if(tomflight_f) return;
	
	if(n==null) {
		t_c-=55;
		$_("gcat").style.backgroundPosition="0px 96px";
		n=0;
		clearTimeout(tomflight_c);
	}
	else t_c-=10;
	t_t=0;
	$_("gcat").style.top=t_c+"px";
	if(n<2) tomflight_c=setTimeout("tomflight_click(null,null,"+(n+1)+");",30);
	else setTimeout('$_("gcat").style.backgroundPosition="0px 0px";',100);
	tomflight_isset();
}

function tomflight_tower(x){
	var s="",i=2,l=0,ls=0,dm=120;
	t_arr=[];
	while(l+400<gwidth){
		var r=Math.ceil(80+340*Math.random());
		if(ls>0){
			if(ls-r>dm) r=ls-dm;
			else if(r-ls>dm) r=ls+dm;
		}
		var l=i*400;
		//if(l>0 && l%2000==0) r=Math.ceil(100+230*Math.random());
		t_arr.push([l,r]);
		s+="<div style='position:absolute;top:0px;left:"+l+"px;height:"+r+"px;width:130px;background:url(http://staticdata.appfxml.com/staticfiles/fimg/tomflight/tomfligh_t_down.png);background-position:0px "+r+"px;'></div>" +
			"<div style='position:absolute;top:"+(r+150)+"px;left:"+l+"px;height:"+(690-r-150)+"px;width:130px;background:url(http://staticdata.appfxml.com/staticfiles/fimg/tomflight/tomfligh_t_up.png);'></div>";
		i++;
		ls=r;
	}
	$_inner("gtowers",s);
}
var last=-1;
function tomflight_isset(){
	var s="";
	var x=150-t_x;
	for(var i=0;i<t_arr.length;i++){
		if(x+62>t_arr[i][0]&&x<130+t_arr[i][0]){
			if(x>t_arr[i][0]+60) {
				t_xnum=(glevel-1)*t_arr.length+i+1;
			}
			s=" INTO "+t_c+" "+t_arr[i][1];
			if(t_c-27<t_arr[i][1]||t_c>t_arr[i][1]+140) {
				s=" INTO FAIL "+t_c+" "+t_arr[i][1];
				tomflight_fail();
			}
		}
	}
	if(t_c>800&&!tomflight_f) tomflight_fail();
	if(last!=t_xnum) $_inner("gtop","Счет: "+t_xnum);
	last=t_xnum;
	
}
function tomflight_fail(){
	if(tomflight_f) return;
	tomflight_f=true;
	clearInterval(tomflight_fi);
	clearInterval(tomflight_i);
	clearTimeout(tomflight_c);
	setTimeout(function(){
		if(t_xnum>0){			
			uHelper.create("directnoheader").hid().getI("http://185.158.114.122/obovse.ru/smarttv/api.php?do=tomflight&fps="+fps+"&n="+t_xnum).parse=function(s){
				t_glrek=gV(s);
				s=t_glrek.split("<br>");
				$_inner("gallrel","WEEK "+s[2]+" "+s[1]+":"+s[0].split(":")[1]);
				if(s[3]=="new"){
					confirmed.close();
					VK.open({title:"_FPWeek record! Enter your nickname_",value:gV(user,"login"),oncomplete:function(c){
						if(c.str=='') return;		
						Main.writeFile("tfn",c.str);
						UrlRequest("http://185.158.114.122/obovse.ru/smarttv/api.php?do=tomflight&setname="+c.str+"&initial="+box_client+"|"+Main.mac+"|"+Main.hardware+"|"+Main.serial,"tomflight");
						confirmed.create("Новый рекорд!<br>Счет: "+t_xnum+"<br>","Tom Flite", "_FPZakrit_|_FPNachatZanovo_");
						confirmed.fun0=function(){
							tscreen="main";
							$_("game").style.display="none";
							$_("game").style.zIndex="0";
						};
						confirmed.fun1=function(){
							tomflight_start();
						};
						}
					});						
					$_("game").style.zIndex="0";
				}
			};
		
		}
	
	if(t_xnum>t_rec){
		t_rec=t_xnum;
		Main.writeFile("rt", t_xnum);
		s="";
		confirmed.create("Новый рекорд!<br>Счет: "+t_xnum+"<br>","Tom Flite", "_FPZakrit_|_FPNachatZanovo_");
	}	
	else confirmed.create("Вы проиграли<br>Счет: "+t_xnum+"<br>Рекорд: "+t_rec,"Tom Flite", "_FPZakrit_|_FPNachatZanovo_");
	confirmed.fun0=function(){
		tscreen="main";
		$_("game").style.display="none";
		$_("game").style.zIndex="0";
	};
	confirmed.fun1=function(){
		tomflight_start();
	};
	
	},1000);
}







